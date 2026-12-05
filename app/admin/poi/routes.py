from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.poi import service
from app.admin.poi.forms import POICreateForm, POIUpdateForm
from app.admin.poi.service import PAGE_SIZE
from app.shared.deps import get_db, require_csrf
from app.shared.security import require_admin
from app.templating import templates


router = APIRouter(
    prefix="/admin",
    tags=["admin-poi"],
    dependencies=[Depends(require_admin), Depends(require_csrf)],
)


async def _render_list(
    request: Request,
    db: AsyncSession,
    search: Optional[str],
    categorie: Optional[str],
    actif: Optional[bool],
    page: int,
    template: str,
):
    rows, total = await service.list_poi(db, search, categorie, actif, page)
    categories = await service.list_categories(db)
    total_pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    return templates.TemplateResponse(template, {
        "request": request,
        "pois": rows,
        "total": total,
        "page": page,
        "total_pages": total_pages,
        "categories": categories,
        "search": search or "",
        "categorie": categorie or "",
        "actif": actif,
        "active": "poi",
    })


def _parse_actif(value: Optional[str]) -> Optional[bool]:
    if value == "true":
        return True
    if value == "false":
        return False
    return None


@router.get("/poi", response_class=HTMLResponse)
async def admin_poi(
    request: Request,
    search: Optional[str] = None,
    categorie: Optional[str] = None,
    actif: Optional[str] = None,
    page: int = 1,
    db: AsyncSession = Depends(get_db),
):
    return await _render_list(
        request, db, search, categorie, _parse_actif(actif), max(1, page),
        "admin/poi/poi.html",
    )


@router.get("/poi/list", response_class=HTMLResponse)
async def admin_poi_list(
    request: Request,
    search: Optional[str] = None,
    categorie: Optional[str] = None,
    actif: Optional[str] = None,
    page: int = 1,
    db: AsyncSession = Depends(get_db),
):
    return await _render_list(
        request, db, search, categorie, _parse_actif(actif), max(1, page),
        "admin/poi/partials/_poi_list.html",
    )


@router.post("/poi/create", response_class=HTMLResponse)
async def create_poi(
    request: Request,
    form: POICreateForm = Depends(POICreateForm.as_form),
    db: AsyncSession = Depends(get_db),
):
    await service.create_poi(db, form.model_dump())
    return await _render_list(
        request, db, None, None, None, 1,
        "admin/poi/partials/_poi_list.html",
    )


@router.post("/poi/{poi_id}/edit", response_class=HTMLResponse)
async def edit_poi(
    request: Request,
    poi_id: UUID,
    form: POIUpdateForm = Depends(POIUpdateForm.as_form),
    db: AsyncSession = Depends(get_db),
):
    poi = await service.update_poi(db, poi_id, form.model_dump(exclude_none=True))
    if not poi:
        return HTMLResponse("", status_code=404)
    coords = await service.get_coords(db, poi.id)
    return templates.TemplateResponse(
        "admin/poi/partials/_poi_row.html",
        {"request": request, "poi": poi, "coords": coords},
    )


@router.post("/poi/{poi_id}/toggle", response_class=HTMLResponse)
async def toggle_poi(
    request: Request,
    poi_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    poi = await service.toggle_actif(db, poi_id)
    if not poi:
        return HTMLResponse("", status_code=404)
    coords = await service.get_coords(db, poi.id)
    return templates.TemplateResponse(
        "admin/poi/partials/_poi_row.html",
        {"request": request, "poi": poi, "coords": coords},
    )


@router.post("/poi/{poi_id}/delete", response_class=HTMLResponse)
async def delete_poi(
    request: Request,
    poi_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    ok = await service.delete_poi_custom(db, poi_id)
    if not ok:
        return HTMLResponse("", status_code=400)
    return HTMLResponse("")
