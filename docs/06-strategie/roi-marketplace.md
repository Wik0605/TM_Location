# Plan stratégique TM_Location — Marketplace multi-rôles

## Contexte

TM_Location est aujourd'hui une plateforme mono-admin : un seul loueur (toi) gère un parc de véhicules via un back-office admin, les clients réservent via OAuth Google/Facebook. **Objectif** : transformer TM_Location en **marketplace multi-propriétaires** où chaque propriétaire gère ses véhicules, ses conditions, et à terme sa propre vitrine, inspiré du modèle économique Unreal Engine (plateforme + marketplace de templates).

Trois rôles cibles : **Admin** (toi), **Propriétaire** (publie ses voitures, fixe ses conditions, reçoit les paiements), **Client** (découvre, réserve, paie). Paiement intégré via Mobile Money. Pédagogie intégrée (Madagascar = WhatsApp first, bilingue malgache/français).

## Recommandations clés

- **Architecture** : Monolithe modulaire FastAPI (pas de microservices maintenant). Un seul service à exploiter en VPS Coolify. Extraction de services possible plus tard (paiement d'abord).
- **Builder owner** : Templates paramétrables d'abord (3-5 vitrines prédéfinies, personnalisables par formulaire). Pas de drag-and-drop avant d'avoir 50+ owners actifs.
- **API publique + marketplace de templates** : Phase 3 uniquement. D'abord être le meilleur service de location à Madagascar, ensuite ouvrir la marketplace (ordre historique d'Unreal).
- **Modèle économique** : Commission 10-15% par réservation (principal) + abonnement owner premium (stats, templates premium, 0% commission) + marketplace plus tard.

---

## Phase 1 — Multi-rôles + Paiement (0-3 mois)

**Objectif** : Permettre à d'autres propriétaires de publier leurs voitures et recevoir des paiements.

### 1.1 RBAC — Rôles formalisés

Introduire un enum `UserRole` : `ADMIN`, `OWNER`, `CLIENT`. Migration Alembic pour ajouter `role` sur `User`. Guard `require_role(role)` dans `app/auth/` réutilisant la logique existante de `require_admin()` dans `app/admin/`.

**Fichiers clés** :
- `app/models/user.py` (ajouter `role`, `is_verified_owner`, `commission_rate`)
- `app/auth/dependencies.py` (nouveau `require_role`)
- `alembic/versions/` (nouvelle migration)

### 1.2 Lien Propriétaire ↔ Véhicule

Ajouter `owner_id: UUID` (FK `User.id`) sur `Voiture`. Backfill : toutes les voitures existantes appartiennent à l'admin principal. Ajouter champs conditions flexibles sur `Voiture` :
- `conditions: JSONB` — caution, km inclus/jour, âge min conducteur, carburant, assurance incluse, politique annulation, extras (GPS, siège bébé...)
- `is_published: bool`, `moderation_status: enum('pending', 'approved', 'rejected')`

**Fichiers clés** :
- `app/models/voiture.py`
- Nouvelle migration Alembic

### 1.3 Espace Propriétaire (dashboard owner)

Nouveau module `app/owners/` symétrique à `app/admin/` mais scopé à `owner_id` :
- `/owner/voitures` — CRUD ses voitures uniquement
- `/owner/reservations` — ses réservations (statut, revenus, calendrier)
- `/owner/stats` — revenus, taux d'occupation, avis
- `/owner/profil` — infos, photo, bio, Mobile Money account
- `/owner/onboarding` — formulaire d'inscription (KYC léger : CIN, photo véhicule, immatriculation)

Réutiliser les templates admin en les adaptant (base commune dans `templates/_shared/`).

### 1.4 Paiement Mobile Money

Nouveau module `app/payments/` isolé (prêt à devenir un microservice plus tard).
- Modèle `Payment` (id, reservation_id, amount, provider, provider_ref, status, owner_payout_amount, commission_amount, created_at, settled_at)
- Modèle `Payout` (owner_id, period, amount, status)
- Intégration **Mvola, Orange Money, Airtel Money** (voir [[project_mobile_money]])
- Webhooks providers pour confirmation paiement
- Split automatique : commission plateforme + montant propriétaire

**Fichiers clés** :
- `app/payments/models.py`
- `app/payments/providers/{mvola,orange,airtel}.py`
- `app/payments/webhooks.py`
- `app/bookings/service.py` (flow réservation → paiement → confirmation)

### 1.5 Flow réservation v2

Actuellement : `Location` est créée directement. Nouveau flow :
1. Client demande réservation → `ReservationRequest` (statut `pending_owner_approval`)
2. Owner accepte/refuse (notification WhatsApp/email)
3. Si accepté → Client paie → `Payment` confirmé → `Reservation` (statut `confirmed`)
4. Après location : Client laisse un `Review` sur le véhicule et l'owner

**Fichiers clés** :
- `app/models/reservation.py` (refonte)
- `app/bookings/` (nouveau module)
- `app/models/review.py` (nouveau)

---

## Phase 2 — Vitrines Owner + API publique (3-6 mois)

### 2.1 Templates paramétrables

5 templates de vitrines propriétaires :
1. **Classique** — clean, blanc/bleu
2. **Premium** — noir/or, luxe
3. **Sport** — rouge/noir, voitures sportives
4. **Familial** — vert/pastel, SUV/monospaces
5. **Économique** — jaune/bleu, low-cost

Chaque owner choisit un template, personnalise :
- Logo, couleur principale, couleur secondaire
- Nom de la vitrine, slogan
- Photo de couverture
- Textes libres (à propos, contact, conditions générales)

URL : `tm-location.mg/owners/<slug>` ou sous-domaine custom plus tard (`toyota-antananarivo.tm-location.mg`).

**Fichiers clés** :
- `app/owners/storefront/` (nouveau)
- `app/templates/storefronts/{classic,premium,sport,family,economy}/`
- Modèle `OwnerStorefront` (owner_id, template_id, customization: JSONB)

### 2.2 API REST publique

Centraliser et documenter l'API avec FastAPI auto-docs (`/docs` Swagger, `/redoc`).
- Endpoints publics : `GET /api/v1/vehicles`, `GET /api/v1/vehicles/{id}`, `POST /api/v1/reservations`, `POST /api/v1/payments`
- Auth par **API keys** pour owners (chaque owner peut avoir sa propre clé pour alimenter son site externe s'il en a un)
- Rate limiting par API key (SlowAPI déjà présent)

**Fichiers clés** :
- `app/public_api/v1/` (nouveau module)
- `app/models/api_key.py` (nouveau)

### 2.3 Pédagogie utilisateurs

- **Onboarding guidé** : bibliothèque **Shepherd.js** (léger, compatible HTMX). Tour interactif à la 1ère connexion owner + client.
- **Centre d'aide** : page `/aide` avec FAQ par rôle (owner/client). Vidéos courtes auto-hébergées (<60s).
- **Bilingue** : Malgache + Français via `app/i18n/` (fichiers JSON de traductions, middleware de détection langue).
- **Contact WhatsApp** : bouton flottant vers ton numéro pour support direct.

---

## Phase 3 — Modèle Unreal : Marketplace de templates (6-12 mois)

**Déclencheur** : attendre 50+ owners actifs et une communauté dev de l'écosystème malgache.

### 3.1 SDK + Marketplace templates

- Publier un **SDK JavaScript léger** (`tm-location-sdk-js`) sur npm pour que les devs externes créent des vitrines custom qui consomment l'API publique.
- Ouvrir un **marketplace** : les devs soumettent leurs templates (thèmes) → modération → publication. Les owners les achètent (ex : 50 000 Ar), TM_Location prend **30% de commission** (exact modèle Unreal/Unity Asset Store).
- Modèle `TemplateListing`, `TemplatePurchase`.

### 3.2 Builder drag-and-drop (optionnel, si demande forte)

Si la demande owner existe : intégrer **GrapesJS** ou **Craft.js** pour un vrai builder visuel. Lourd (~3 mois de dev), à ne faire que si Phase 2.1 (templates paramétrables) montre ses limites.

---

## Fichiers critiques à modifier/créer

| Fichier | Rôle |
|---------|------|
| `app/models/user.py` | Ajout `role`, `is_verified_owner`, champs owner |
| `app/models/voiture.py` | Ajout `owner_id`, `conditions: JSONB`, `moderation_status` |
| `app/models/reservation.py` | Refonte en `ReservationRequest` → `Reservation` |
| `app/models/payment.py` | **Nouveau** — Payment, Payout, split commission |
| `app/models/review.py` | **Nouveau** — avis clients sur voitures et owners |
| `app/models/api_key.py` | **Nouveau** — clés API owners (Phase 2) |
| `app/owners/` | **Nouveau module** — dashboard, storefront, onboarding |
| `app/bookings/` | **Nouveau module** — flow réservation v2 |
| `app/payments/` | **Nouveau module** — Mobile Money + webhooks |
| `app/public_api/v1/` | **Nouveau module** — API REST documentée (Phase 2) |
| `app/auth/dependencies.py` | `require_role(ADMIN\|OWNER\|CLIENT)` |
| `app/i18n/` | **Nouveau** — traductions MG/FR |
| `alembic/versions/` | Migrations incrémentales à chaque phase |

## Vérification bout-en-bout (Phase 1)

1. **Créer un compte owner** : OAuth Google → remplir KYC → statut `pending` → admin valide → owner publie une voiture.
2. **Publier une voiture** : owner remplit formulaire + conditions (caution, km, âge min) → statut `pending moderation` → admin approuve.
3. **Réserver** : client connecté → clique "Réserver" → `ReservationRequest` créée → owner reçoit notification → accepte.
4. **Payer** : client paie via Mvola sandbox → webhook confirme → `Reservation` passe `confirmed` → split automatique (commission + payout owner).
5. **Dashboard owner** : voit la résa, le revenu net, calendrier mis à jour.
6. **Isolation rôles** : owner A ne peut pas voir les voitures/résas de owner B (tests unitaires + E2E sur `require_role` + scoping `owner_id`).

Tests à écrire : `tests/test_rbac.py`, `tests/test_payment_split.py`, `tests/test_reservation_flow.py`.

---

## Est-ce la meilleure idée business ?

**Oui, si l'exécution est progressive.** Le modèle Unreal marche parce qu'Unreal a d'abord été le meilleur moteur de jeu, puis a ouvert la marketplace. Appliqué à TM_Location :

1. **Sois le meilleur service de location à Madagascar** (Phase 1).
2. **Ouvre aux owners externes avec des outils premium** (Phase 2).
3. **Ouvre la marketplace à l'écosystème dev** (Phase 3).

L'erreur classique = construire la marketplace trop tôt → galerie vide → échec. L'ordre et la patience sont plus importants que l'ambition.

---

## Est-ce que cela allège la charge de travail des propriétaires ?

Oui, mais seulement si on automatise vraiment les bons points. Analyse honnête.

### Ce qui allège réellement

**1. Fini la gestion manuelle du planning**
Aujourd'hui, un loueur à Madagascar gère son calendrier sur WhatsApp + papier + tête. Risque : double réservation, oubli, négociation chronophage. Avec TM_Location :
- Calendrier auto-bloqué dès qu'une résa est confirmée → **plus de double booking**.
- Les clients voient les dispos en temps réel → **moins d'allers-retours WhatsApp**.

**2. Paiement automatisé**
Aujourd'hui : le loueur court après la caution, négocie l'avance, vérifie si Mvola est arrivé. Avec paiement intégré :
- Paiement bloqué à la réservation → **zéro impayé**.
- Split automatique (commission + payout) → **comptabilité faite toute seule**.
- Caution gérée par la plateforme → **plus de disputes**.

**3. Filtrage des clients sérieux**
Un client qui paie en ligne est 10x plus sérieux qu'un contact WhatsApp. Le loueur ne perd plus de temps avec les curieux.

**4. Visibilité sans effort marketing**
Il publie une fois, la plateforme amène les clients. Fini les posts Facebook quotidiens.

### Ce qui NE l'allège PAS (voire alourdit)

**1. Prise en charge physique du véhicule** : remise des clés, inspection, état des lieux, retour — non automatisable.

**2. Onboarding initial lourd** : fiche owner, photos, conditions, KYC. C'est là que beaucoup abandonnent. **Solution** : prévoir un service "photo/onboarding assisté" payant (toi ou prestataire).

**3. Litiges clients** : dégâts, retards, carburant. La plateforme peut cadrer (photos avant/après, assurance) mais pas éliminer.

**4. Modération et avis négatifs** : nouvelle charge mentale (répondre aux avis, maintenir sa réputation).

### Estimation chiffrée (loueur avec 3-5 voitures)

| Tâche | Avant (h/sem) | Après TM_Location |
|---|---|---|
| Répondre aux demandes | 8-10 h | 2 h |
| Gérer calendrier | 3 h | 0.5 h |
| Chasser les paiements | 2-3 h | 0 h |
| Comptabilité | 2 h | 0.5 h |
| Marketing/Facebook | 4-5 h | 1 h |
| **Total admin** | **~20 h/sem** | **~4 h/sem** |

**Gain : ~15h/semaine libérées**. Argument de vente clé : *"double ton parc sans doubler ton temps"*.

### Point critique

**Le gain n'est réel que si le paiement Mobile Money est bien intégré.** Sans ça, le loueur retombe dans les appels WhatsApp pour confirmer le Mvola → la plateforme n'apporte rien de plus qu'un annuaire Facebook. **Mobile Money = cœur de la valeur ajoutée**, pas une feature annexe.
