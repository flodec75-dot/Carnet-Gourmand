# Carnet Gourmand

Application mobile (iPhone, Android, aperçu web) pour récupérer des recettes depuis un lien, un texte ou une
photo, les ranger et les cuisiner pas à pas.

- **Application** : Expo / React Native, TypeScript — dossier `frontend/`
- **Serveur** : FastAPI, Python, base MongoDB — dossier `backend/`
- **Services externes** : Emergent (connexion Google, IA, stockage des photos), Clerk (SMS), RevenueCat (abonnement)

## Où trouver quoi

### Serveur (`backend/`)

| Emplacement | Rôle |
|---|---|
| `server.py` | Démarrage : assemble les routes |
| `config.py` | Réglages : catégories, limites, quotas |
| `database.py` | Connexion à MongoDB et index |
| `models/` | Forme des données, un fichier par sujet |
| `routes/` | Adresses de l'API, un fichier par sujet (recettes, import, courses…) |
| `services/` | Le travail lui-même : IA, lecture des liens, images, abonnement… |
| `templates/` | Page affichée après la connexion Google sur téléphone |

Une route vérifie l'utilisateur, appelle un service et renvoie le résultat. Pour changer de fournisseur, un seul
fichier est concerné : `services/ai.py` (IA), `services/storage.py` (photos), `services/google_auth.py` (Google ;
l'adresse de la page de connexion est dans `frontend/src/auth.tsx`).

### Application (`frontend/`)

| Emplacement | Rôle |
|---|---|
| `app/` | Les écrans : chaque fichier est une page |
| `src/components/` | Morceaux d'écran, rangés par page (`recipe/`, `edit/`, `import/`, `plan/`) |
| `src/api/` | Appels au serveur et forme des données |
| `src/hooks/` | Comportements réutilisables (appareil photo, quota d'imports) |
| `src/utils/` | Dates, mise en forme, images, envoi de fichiers |
| `src/constants.ts` | Valeurs partagées |
| `src/theme.ts`, `src/fonts.ts` | Couleurs, polices, espacements |

## Réglages du serveur (`backend/.env`)

| Variable | Utilité |
|---|---|
| `MONGO_URL`, `DB_NAME` | Base de données |
| `EMERGENT_LLM_KEY` | Extraction par l'IA |
| `EMERGENT_STORAGE_KEY` | Stockage des photos |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Connexion par SMS |
| `REVENUECAT_SECRET_KEY` | Vérification de l'abonnement Pro. Sans elle, le serveur n'applique pas les limites Pro |

Ne mettez jamais ces clés dans GitHub.

## Tester le serveur

Les tests locaux n'ont besoin ni de base de données, ni d'IA, ni de réseau :

```bash
cd backend
python -m pytest -c tests/local/pytest.ini tests/local
```

Les autres fichiers de `backend/tests/` s'exécutent dans l'environnement Emergent, sur un serveur en marche.

Les conventions du modèle Expo d'origine sont décrites dans `TEMPLATE.md`.
