# Règles Firestore obsolètes — NE PAS DÉPLOYER

Ces fichiers sont conservés pour l'historique uniquement. Les copier dans
`firestore.rules` réintroduirait des failles corrigées :

| Fichier | Failles qu'il rouvrirait |
|---|---|
| `firestore-rules-backup-avril2026…` | auto-promotion admin / Premium (Phase 60), appartenance aux groupes sans code (Phase 61), liaison parent |
| `firestore-rules-backup-phase56…` | idem |
| `firestore-rules-backup-phase60…` | appartenance aux groupes sans code (Phase 61), liaison parent impossible (`codes_parent` absent) |

Le garde-fou `scripts/verifier-regles-firestore.cjs` refuse de toute façon leur déploiement.
Point de retour arrière valable : `firestore-rules-backup-phase61-etape1.txt` (racine du projet).
