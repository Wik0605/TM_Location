from typing import Optional

from fastapi import Form
from pydantic import BaseModel, Field


class POICreateForm(BaseModel):
    nom: str = Field(..., min_length=1, max_length=200)
    categorie: str = Field(..., min_length=1, max_length=50)
    sous_categorie: Optional[str] = Field(None, max_length=50)
    adresse: Optional[str] = Field(None, max_length=500)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)

    @classmethod
    def as_form(
        cls,
        nom: str = Form(...),
        categorie: str = Form(...),
        sous_categorie: Optional[str] = Form(None),
        adresse: Optional[str] = Form(None),
        lat: float = Form(...),
        lon: float = Form(...),
    ) -> "POICreateForm":
        return cls(
            nom=nom,
            categorie=categorie,
            sous_categorie=sous_categorie or None,
            adresse=adresse or None,
            lat=lat,
            lon=lon,
        )


class POIUpdateForm(BaseModel):
    nom: Optional[str] = Field(None, min_length=1, max_length=200)
    categorie: Optional[str] = Field(None, min_length=1, max_length=50)
    sous_categorie: Optional[str] = Field(None, max_length=50)
    adresse: Optional[str] = Field(None, max_length=500)
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lon: Optional[float] = Field(None, ge=-180, le=180)

    @classmethod
    def as_form(
        cls,
        nom: Optional[str] = Form(None),
        categorie: Optional[str] = Form(None),
        sous_categorie: Optional[str] = Form(None),
        adresse: Optional[str] = Form(None),
        lat: Optional[float] = Form(None),
        lon: Optional[float] = Form(None),
    ) -> "POIUpdateForm":
        return cls(
            nom=nom,
            categorie=categorie,
            sous_categorie=sous_categorie,
            adresse=adresse,
            lat=lat,
            lon=lon,
        )
