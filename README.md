# On0ma

Plugin indépendant pour **Pi Roam** qui compare des noms de marque. Il rapproche les marques françaises et de l’Union européenne, les dénominations du Registre national des entreprises et les réponses RDAP de 13 extensions. Interface en français et outils pour agents.

> Outil de présélection, sans affiliation à l’INPI. Un résultat vide ne garantit ni la liberté d’exploitation ni la disponibilité commerciale du domaine.

## Installation

Prérequis : Pi Roam démarré, Git et droits d’installation sur le serveur. Conserver le répertoire cloné : Pi utilise cette source locale.

```sh
git clone --branch v0.1.9 https://github.com/sinlalune/on0ma.git
cd on0ma
pi-roam plugin install "$PWD"
```

Demander à l’agent : « Crée et ouvre un panneau On0ma dans cette session ». Déplier **Connexions**, renseigner ses propres [accès techniques INPI](https://www.inpi.fr/ressources/propriete-intellectuelle/acces-aux-api-et-ftp) pour Marques et/ou Entreprises et tester chaque connexion. RDAP ne nécessite aucun compte. Aucun compte n’est fourni avec le plugin.

## Panneaux issus de la v0.1.6

Pi Roam distingue les panneaux par identifiant de plugin. Ne pas remplacer directement `toure.onoma` par `toure.on0ma` sur une installation configurée : le nouveau plugin ne reprend pas les accès de l’ancien. Pour garder les panneaux et leur coffre, utiliser la branche `compat-inpi` dans le répertoire déjà installé puis appliquer les changements dans Pi Roam. Dans ce mode, les outils conservent le préfixe `toure__onoma__`.

## Confidentialité et accès

Les recherches sont envoyées aux services sélectionnés. Ne jamais coller d’identifiants dans la conversation ni joindre de cookies à un ticket. Les résultats renvoyés aux agents peuvent apparaître dans les conversations. Utiliser une session privée de confiance.

Créer un panneau avec `toure__on0ma__inpi__make` dans une session de confiance. Administrateurs humains : enregistrer, tester ou supprimer chaque compte séparément. Éditeurs et agents admis : `run` avec id du panneau, provider pi ou rne, operation test (term vide) ou search (nom simple). PI accepte aussi notice, xml (FR1234567), number (1234567). Pour les marques, seule la première page est résumée. Ce diagnostic ne prouve pas la disponibilité juridique. Les appels réseau consomment du quota. Aucune relance automatique sur HTTP 405. Les compteurs de recherches et de connexions ne mesurent pas les unités facturées par le serveur. Ne pas partager le panneau avec des éditeurs non autorisés.

Les identifiants sont dans le coffre Pi, pas dans les outils. Sessions côté serveur en mémoire par panneau et API, réutilisées au plus 10 min. Un test force la connexion ; une 401 sur session réutilisée autorise une seule reconnexion. Remplacement et suppression invalident la session locale. Pause sur HTTP 429 ou quota nul, selon Retry-After (sinon 60 s). Supprimer efface la connexion locale sans révoquer les sessions distantes.



## Recherche de marques

`toure__on0ma__inpi__scan` : id du panneau, term (un mot), classes (optionnel, union), variants (par défaut oui : accents et O/0), excludeClosed (par défaut non, exclusions limitées à certains statuts, inconnus conservés), fresh (force la mise à jour). Cache en mémoire 15 min pour les résultats complets, 30 entrées maximum, pas de credentials. `exact` compte les noms identiques aux graphies générées, casse ignorée ; `incomplete` indique une limite de pagination, une divergence de comptage ou un avertissement. Positions jusqu’à 500, pages de 200, maximum six pages. Recherches limitées à FR et EU : ni les enregistrements internationaux WO ni les marques nationales des autres États membres ne sont inclus. Vérifier les libellés, dates et territoires dans les notices avant toute décision. Tests : `node --test test/*.test.ts`.

## Domaines

`domains` (outil agent) envoie `name` et les extensions demandées aux registres RDAP publics correspondants. Pas de compte, pas de prix ni de commande. Sources HTTPS fixées dans `domains.ts` d’après le répertoire IANA. `registered` : objet domaine correspondant ; `not_found` : erreur RDAP 404, vérifier les réservations et tarifs chez un registrar ; `unknown` : notamment .io et .eu non pris en charge. Ne pas envoyer un nom confidentiel sans accord.

## Comparaison

Vue On0ma : un seul nom alphanumérique à la fois, douze recherches locales à la vue. L’outil `evaluate` accepte les paramètres de `scan` plus `extensions` (liste vide pour désactiver RDAP). Par défaut les statuts clos identifiés sont écartés. RNE : cinq pages maximum de 100 par graphie, cinq lignes visibles puis liste dépliable. Décompte par SIREN unique toutes graphies confondues, partiel si nécessaire. Recherche « contient », sans filtre de statut. Les erreurs restent propres à chaque source. Le tableau n’est pas synchronisé avec les recherches des agents.

## Développement

Node.js ≥ 26.15.1. `npm install --ignore-scripts`, `npm test` (réponses simulées, sans compte), puis `npm run check`. Le moteur `engine.ts` ne dépend ni de Pi ni du réseau. Les connecteurs résident dans `client.ts` et `domains.ts`. Ne pas inclure de données réelles dans les tests ou les demandes de contribution.

## Licence

[MIT](LICENSE) pour le code d’On0ma. Les données, services et marques de tiers restent soumis à leurs propres conditions.
