/**
 * ============================================================================
 * VALIDATION DES COMPTES PROFESSEURS — PedaClic (audit sécurité 09/12/2026)
 * ============================================================================
 * Panneau affiché en tête de la gestion des utilisateurs (UserManager).
 * Liste les comptes inscrits comme « professeur » en attente de validation
 * (users.profValide === false) et permet à l'admin de :
 *   - VALIDER   → profValide = true : le compte obtient ses droits enseignant ;
 *   - REFUSER   → isActive = false : le compte est désactivé (réversible
 *                 depuis la liste des utilisateurs).
 * Le panneau ne s'affiche pas quand aucune demande n'est en attente.
 * Seul l'admin peut modifier `profValide` (firestore.rules → users).
 * ============================================================================
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  getDocs,
  updateDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../contexts/AuthContext';
import { profEstEnAttente } from '../../config/validationProfs';

/** Demande d'activation d'un compte professeur. */
interface DemandeProf {
  uid: string;
  displayName: string;
  email: string;
  createdAt: Date | null;
}

interface ValidationProfsProps {
  /** Appelé après une validation / un refus, pour rafraîchir la liste générale. */
  onChange?: () => void;
}

const ValidationProfs: React.FC<ValidationProfsProps> = ({ onChange }) => {
  const { currentUser } = useAuth();
  const [demandes, setDemandes] = useState<DemandeProf[]>([]);
  const [chargement, setChargement] = useState(true);
  const [enCours, setEnCours] = useState<string | null>(null); // uid en traitement
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  /**
   * Charge les comptes professeurs en attente. On lit tous les professeurs
   * (peu nombreux) et on filtre ici avec la MÊME règle que firestore.rules :
   * un compte créé via une ancienne version de l'application n'a pas le
   * champ profValide, une requête « profValide == false » le manquerait.
   */
  const charger = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'prof'))
      );
      const liste = snap.docs
        .map((d) => ({ d, data: d.data() }))
        .filter(({ data }) =>
          // Les comptes déjà refusés (désactivés) ne sont plus proposés.
          data.isActive !== false &&
          profEstEnAttente(data.profValide, data.createdAt?.toDate?.() ?? null)
        )
        .map(({ d, data }) => ({
          uid: d.id,
          displayName: data.displayName || '(sans nom)',
          email: data.email || '',
          createdAt: data.createdAt?.toDate?.() ?? null,
        }))
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
      setDemandes(liste);
    } catch (e) {
      console.error('[ValidationProfs] Chargement impossible :', e);
      setErreur('Impossible de charger les demandes de comptes professeurs.');
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  /** Valide le compte : droits enseignant accordés. */
  const valider = async (d: DemandeProf) => {
    setEnCours(d.uid);
    setErreur(null);
    try {
      await updateDoc(doc(db, 'users', d.uid), {
        profValide: true,
        profValideLe: serverTimestamp(),
        profValidePar: currentUser?.uid ?? null,
      });
      setMessage(`✅ Compte de ${d.displayName} validé.`);
      setDemandes((liste) => liste.filter((x) => x.uid !== d.uid));
      onChange?.();
    } catch (e) {
      console.error('[ValidationProfs] Validation impossible :', e);
      setErreur(`Échec de la validation de ${d.displayName}.`);
    } finally {
      setEnCours(null);
    }
  };

  /** Refuse la demande : le compte est désactivé (réversible par l'admin). */
  const refuser = async (d: DemandeProf) => {
    if (!window.confirm(
      `Refuser la demande de ${d.displayName} (${d.email}) ?\n` +
      'Le compte sera désactivé. Vous pourrez le réactiver depuis la liste des utilisateurs.'
    )) return;
    setEnCours(d.uid);
    setErreur(null);
    try {
      await updateDoc(doc(db, 'users', d.uid), { isActive: false });
      setMessage(`🚫 Demande de ${d.displayName} refusée (compte désactivé).`);
      setDemandes((liste) => liste.filter((x) => x.uid !== d.uid));
      onChange?.();
    } catch (e) {
      console.error('[ValidationProfs] Refus impossible :', e);
      setErreur(`Échec du refus de ${d.displayName}.`);
    } finally {
      setEnCours(null);
    }
  };

  // Rien à afficher pendant le chargement (évite un « flash » du panneau),
  // ni quand il n'y a ni demande, ni message, ni erreur.
  if (chargement) return null;
  if (demandes.length === 0 && !message && !erreur) return null;

  return (
    /* <!-- Encadré mis en évidence en haut de la gestion des utilisateurs --> */
    <section className="validation-profs" aria-labelledby="validation-profs-titre">
      <h2 id="validation-profs-titre" className="validation-profs__titre">
        👩‍🏫 Comptes professeurs à valider
        {demandes.length > 0 && <span className="validation-profs__nombre">{demandes.length}</span>}
      </h2>
      <p className="validation-profs__aide">
        Vérifiez l'identité de chaque enseignant avant de valider : un compte
        validé peut créer des classes, consulter les résultats de ses élèves
        et leur envoyer des notifications.
      </p>

      {message && <div className="validation-profs__message" role="status">{message}</div>}
      {erreur && <div className="validation-profs__erreur" role="alert">⚠️ {erreur}</div>}

      {/* <!-- Liste des demandes --> */}
      {demandes.length > 0 && (
        <ul className="validation-profs__liste">
          {demandes.map((d) => (
            <li key={d.uid} className="validation-profs__item">
              <div className="validation-profs__identite">
                <strong>{d.displayName}</strong>
                <span>{d.email}</span>
                {d.createdAt && (
                  <small>Inscrit le {d.createdAt.toLocaleDateString('fr-FR')}</small>
                )}
              </div>
              <div className="validation-profs__actions">
                <button
                  type="button"
                  className="admin-btn admin-btn-primary"
                  disabled={enCours === d.uid}
                  onClick={() => valider(d)}
                >
                  {enCours === d.uid ? '…' : '✓ Valider'}
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-outline"
                  disabled={enCours === d.uid}
                  onClick={() => refuser(d)}
                >
                  Refuser
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default ValidationProfs;
