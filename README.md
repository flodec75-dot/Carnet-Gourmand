# Carnet Gourmand

Application mobile (iPhone, Android, aperçu web) pour récupérer des recettes depuis un lien, un texte ou une
photo, les ranger et les cuisiner pas à pas.

- **Application** : Expo / React Native, TypeScript — dossier `frontend/`
- **Serveur** : FastAPI, Python, base MongoDB — dossier `backend/`
- **Services externes** : Google Cloud Run (serveur), MongoDB Atlas (données), Cloudflare R2 (photos), Google Gemini (IA),
  connexion Google, Expo EAS (création de l'app)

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
| `outils/` | Transfert depuis Emergent et sauvegardes |
| `templates/` | Page affichée après la connexion Google sur téléphone |

Une route vérifie l'utilisateur, appelle un service et renvoie le résultat. Pour changer de fournisseur, un seul
fichier est concerné : `services/ai.py` (IA), `services/storage.py` (photos), `services/google_auth.py` (Google).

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

## Abonnement Pro

Il est coupé : toutes les fonctions sont ouvertes à tous. Pour le remettre, passez `SUBSCRIPTIONS_ENABLED` à vrai dans
`backend/config.py` **et** `frontend/src/constants.ts`, puis renseignez les clés RevenueCat. Il reste seulement un
garde-fou contre les abus : 10 imports par minute et 100 par jour et par personne, 1000 par jour au total (`backend/config.py`).

## Réglages du serveur

Les noms sont dans `backend/env.example`. Sur votre ordinateur, copiez ce fichier sous le nom `backend/.env` ; sur
Cloud Run, saisissez-les dans « Variables et secrets ». **Ne mettez jamais ces valeurs dans GitHub.**

| Variable | Utilité |
|---|---|
| `MONGO_URL`, `DB_NAME` | Base MongoDB Atlas. `carnet_test` pour les essais, `carnet_gourmand` pour la vraie base |
| `PUBLIC_URL` | Adresse du serveur, sans `/` à la fin |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Connexion Google |
| `GEMINI_API_KEY` | Extraction par l'IA (modèle : `GEMINI_MODEL`, facultatif) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Photos et sauvegardes |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | Facultatif : e-mails « mot de passe oublié » (ex. Gmail avec un mot de passe d'application) |
| `REVENUECAT_SECRET_KEY` | Inutile tant que l'abonnement est coupé |

## Installer le serveur sur Cloud Run

1. Créez un service relié à ce dépôt GitHub, avec le fichier `backend/Dockerfile` (dossier de construction : `backend`).
2. Région `europe-west1` (Belgique), accès public autorisé, 1 processeur, 1 Gio de mémoire, 0 instance au minimum et
   2 au maximum. Ce maximum limite la dépense en cas d'abus.
3. Saisissez les réglages ci-dessus. `PUBLIC_URL` n'est connue qu'après la première installation : ajoutez-la ensuite.
4. Dans la console Google (« Clients » OAuth, type « Application Web »), déclarez l'adresse de retour :
   `<PUBLIC_URL>/api/auth/google/callback`.
   Ajoutez aussi un client de type « Android » (nom du paquet de `frontend/app.json` et empreinte SHA-1 de la clé qui
   signe l'APK, visible avec `eas credentials`) : il permet la fenêtre Google du téléphone. Rien à copier dans l'app.
5. Dans Atlas, autorisez les connexions depuis `0.0.0.0/0` : Cloud Run n'a pas d'adresse fixe. Le mot de passe de la base
   est alors la seule protection : il doit être long et généré au hasard.
6. Vérifiez que `<PUBLIC_URL>/health` répond `{"status":"ok"}`.

## Créer l'application avec Expo EAS

Dans `frontend/`, créez la variable `EXPO_PUBLIC_BACKEND_URL` (même valeur que `PUBLIC_URL`) dans les
environnements EAS `preview` et `production`, puis :

```bash
npx eas-cli build --profile preview --platform android
```

## Transférer les données depuis Emergent

Mettez les fichiers téléchargés dans `backend/donnees/emergent/` (`users.json`, `recipes.json`, `shopping.json`,
`meal_plan.json`, `files.json`). Le dossier `donnees/` n'est jamais envoyé sur GitHub. Puis, depuis `backend/` :

```bash
python -m outils.importer_donnees donnees/emergent              # vérifie, n'écrit rien
python -m outils.importer_donnees donnees/emergent --appliquer  # copie dans la base
python -m outils.copier_photos                                  # copie les photos vers R2
```

La copie refuse d'écrire dans une base qui contient déjà des données. Pour la bascule finale, utilisez une base neuve
en changeant `DB_NAME`.

## Sauvegarder

La formule gratuite d'Atlas ne fait pas de sauvegarde. Chaque semaine, et avant tout changement important :

```bash
python -m outils.sauvegarder --vers-r2
```

## Tester le serveur

Les tests locaux n'ont besoin ni de base de données, ni d'IA, ni de réseau :

```bash
cd backend
python -m pytest -c tests/local/pytest.ini tests/local
```

Les autres fichiers de `backend/tests/` datent d'Emergent et s'exécutaient là-bas, sur un serveur en marche.

Les conventions du modèle Expo d'origine sont décrites dans `TEMPLATE.md`.
