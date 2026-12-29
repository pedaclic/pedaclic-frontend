// ============================================================
// PedaClic — Phase 78 : lecture des données du « Bilan famille »
// ------------------------------------------------------------
// LECTURE SEULE. Quatre sources déjà existantes, lues une fois pour toute
// la classe ; mêmes droits et mêmes index qu'avant (aucune règle nouvelle).
// L'observation privée de la fiche Élèves (notes personnelles, téléphone du
// tuteur…) n'est volontairement PAS lue : elle ne doit pas partir en PDF.
// ============================================================
import { getFeuillesByGroupe } from './feuillesNotesService';
import { getAbsencesByPeriod } from './groupeAbsencesService';
import { getSuivisGroupe } from './suiviSeanceService';
import { getQuizClasse } from './profGroupeService';
import { bornesAnnee, type DonneesBilan } from '../utils/bilanFamille';
import type { GroupeProf } from '../types/prof';

export async function chargerDonneesBilan(
  groupe: GroupeProf,
  profId: string,
  eleveIds: string[],
): Promise<DonneesBilan> {
  const { debut, fin } = bornesAnnee(groupe.anneeScolaire);
  const manquantes: string[] = [];
  /** Une source en panne n'empêche pas les autres, mais elle est signalée */
  const lire = <T,>(nom: string, lecture: Promise<T>, vide: T): Promise<T> =>
    lecture.catch((err) => {
      console.error(`[bilanFamille] ${nom} :`, err);
      manquantes.push(nom);
      return vide;
    });

  const [feuilles, appels, suivis, resultats] = await Promise.all([
    lire('feuilles de notes', getFeuillesByGroupe(groupe.id), []),
    lire('appels', getAbsencesByPeriod(groupe.id, debut, fin, profId), []),
    lire('observations de suivi', getSuivisGroupe(groupe.id, profId), []),
    lire('quiz', getQuizClasse(groupe.id, eleveIds), { quiz: {}, complet: true }),
  ]);
  if (!resultats.complet) manquantes.push('quiz avancés');
  return {
    feuilles, appels, suivis, quiz: resultats.quiz, manquantes,
    disciplineIllisible: manquantes.includes('appels') || manquantes.includes('observations de suivi'),
  };
}
