// ============================================================
// PHASE 21 + 22 — PAGE : EntreeEditorPage
// Phase 22 : ajout liens externes, ebooks, médias enrichis
// Routes :
//   /prof/cahiers/:cahierId/nouvelle
//   /prof/cahiers/:cahierId/modifier/:entreeId
// PedaClic — www.pedaclic.sn
// ============================================================

import React, { useState, useEffect, useMemo, useRef } from 'react';
// Pièces jointes : lecture authentifiée (déc. 2026)
import { ouvrirFichierProtege } from '../utils/fichierProtege';
import { LecteurMediaProtege } from '../components/MediaFichierProtege';
import { doc, getDoc, Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import {
  createEntree,
  updateEntree,
  getEntreeById,
  getCahierById,
  getEntreesByCahier,
  updateCahier,
  uploadPieceJointe,
  addPiecesJointes,
  deletePieceJointe,
  resoudreRubriqueIdPourEntree,
  modifierRubrique,
} from '../services/cahierTextesService';
import {
  TYPE_CONTENU_CONFIG,
  STATUT_CONFIG,
  COMPETENCES_PREDEFINIES,
  TYPE_EVAL_LABELS,
} from '../types/cahierTextes.types';
import type {
  EntreeFormData, TypeContenu, StatutSeance,
  TypeEvaluation, CahierTextes,
  EntreeCahier, PieceJointe,
  LienExterne, LienEbook, LienContenuIA, RubriqueCahier, StatutTitre,
} from '../types/cahierTextes.types';
import { STATUT_TITRE_CONFIG, MAX_ACTIVITES_SECONDAIRES } from '../types/cahierTextes.types';
import type { ActiviteSecondaire } from '../types/cahierTextes.types'; // ★ 13/12/2026
// ★ 13/12/2026 — ordre chronologique + chevauchements horaires
import { comparerSeancesAffichage, comparerSeancesChrono, seChevauchent, cleJourSeance } from '../utils/ordreSeances';
// Phase 22 — composants enrichis
import LienExterneEditor from '../components/prof/LienExterneEditor';
import EbookSelector from '../components/prof/EbookSelector';
// Phase 23 — contenus IA
import ContenuIASelector from '../components/prof/ContenuIASelector';
import RichTextEditor from '../components/RichTextEditor';
import Breadcrumbs from '../components/shared/Breadcrumbs';
import { SkeletonDashboard } from '../components/shared/Skeleton';
// Phase 32 — 3e onglet : Quiz rattachés à la séance
import OngletQuizSeance from '../components/prof/OngletQuizSeance';
// Phase 35 — Échéancier de l'exercice à domicile (synchro auto vers travaux_a_faire)
import EcheanceDomicilePicker from '../components/prof/EcheanceDomicilePicker';
import { upsertTravailDepuisExerciceDomicile } from '../services/travauxAFaireService';
import { useToast } from '../contexts/ToastContext';
import { notifierElevesSeance } from '../services/communicationService'; // Phase 54
import ApercuSeanceEleve from '../components/prof/ApercuSeanceEleve';
import { ID_NOUVELLE_SEANCE } from '../components/eleve/SeanceEleve';
import '../styles/CahierTextes.css';
import '../styles/CahierEnrichi.css';
import '../styles/Phase32.css';
import { couleurCahier } from '../utils/couleurCahier';
import { Plus, X } from 'lucide-react';
// Phase 58 — bouton « Copier le lien » de la séance (mode saisie)
import BoutonLienSeance from '../components/prof/BoutonLienSeance';
// Phase 66 — types de séance modifiables (catalogue commun + types du professeur)
import { useTypesSeance } from '../utils/typesSeanceStore';
import { optionsMenu } from '../utils/typesSeance';
import TypesSeanceProfModal from '../components/prof/TypesSeanceProfModal';
// ★ 19/12/2026 — HTML des professeurs nettoyé avant affichage (anti-XSS)
import { htmlRiche } from '../utils/htmlSur';
import '../styles/TypesSeance.css';
import '../styles/CahierDesign.css';  // charte « Tissage et Cahier »
import '../styles/SeanceDesign.css';  // éditeur et page d'un cahier : toujours en dernier

// ─── Formulaire vide ─────────────────────────────────────────
const emptyForm = (): EntreeFormData => ({
  date: new Date().toISOString().slice(0, 10),
  heureDebut: '',
  heureFin: '',
  chapitre: '',
  typeContenu: 'cours',
  contenu: '',
  objectifs: '',
  competences: [],
  rubrique: '',
  statut: 'realise',
  motifAnnulation: '',
  dateReport: '',
  heureReport: '',
  notesPrivees: '',
  isMarqueEvaluation: false,
  typeEvaluation: '',
  dateEvaluationPrevue: '',
  statutEvaluation: 'a_evaluer',
  // Phase 34 — Exercices liés à la leçon (vides par défaut)
  exerciceJour: '',
  exerciceDomicile: '',
  // Phase 35 — Échéance exercice à domicile (null = pas d'échéance)
  echeanceDomicile: null,
});

// ─── Utilitaires de périodisation (trimestre / mois / semaine) ──
//   Utilisés pour organiser le panneau "Séances précédentes" en vignettes
//   cliquables et filtrables de manière hiérarchique.
//   Trimestre 1 = Sept/Oct/Nov, T2 = Déc/Jan/Fév, T3 = Mars/Avr/Mai.
//   Le calendrier scolaire sénégalais (octobre → juillet) est compatible.
function getTrimestreKey(d: Date): string {
  const m = d.getMonth(); // 0 = janvier
  const y = d.getFullYear();
  // Année scolaire basculée : septembre-août
  const anneeScolaire = m >= 8 ? y : y - 1;
  let t: 1 | 2 | 3;
  if (m >= 8 && m <= 10)       t = 1; // sept-oct-nov
  else if (m === 11 || m <= 1) t = 2; // déc-jan-fév
  else                          t = 3; // mars-avr-mai-juin-juil-août
  return `${anneeScolaire}-T${t}`;
}
function getTrimestreLabel(cle: string): string {
  const [anneeScolaire, tag] = cle.split('-');
  const labelT: Record<string, string> = {
    T1: 'Trimestre 1 (sept. – nov.)',
    T2: 'Trimestre 2 (déc. – févr.)',
    T3: 'Trimestre 3 (mars – août)',
  };
  return `${labelT[tag] ?? tag} — ${anneeScolaire}/${Number(anneeScolaire) + 1}`;
}
function getMoisKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function getMoisLabel(cle: string): string {
  const [a, m] = cle.split('-').map(Number);
  return new Date(a, m - 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}
function getLundi(d: Date): Date {
  const x = new Date(d);
  const day = x.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  x.setDate(x.getDate() + diff);
  x.setHours(0, 0, 0, 0);
  return x;
}
function getSemaineKey(d: Date): string {
  return getLundi(d).toISOString().slice(0, 10);
}
function getSemaineLabel(cle: string): string {
  const lundi = new Date(cle);
  const dimanche = new Date(lundi);
  dimanche.setDate(lundi.getDate() + 6);
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  return `Semaine du ${lundi.toLocaleDateString('fr-FR', opts)} au ${dimanche.toLocaleDateString('fr-FR', opts)}`;
}


// ─── Composant principal ─────────────────────────────────────
const EntreeEditorPage: React.FC = () => {
  const { cahierId, entreeId: entreeIdUrl } = useParams<{ cahierId: string; entreeId?: string }>();
  // ★ 24/12/2026 — Enregistrement sur place : une nouvelle séance, une fois créée,
  // garde son identifiant ici. L'éditeur passe en mode « modification » sans être
  // rechargé, et l'enregistrement suivant met à jour la MÊME séance.
  const [idCree, setIdCree] = useState<string | null>(null);
  const entreeId = entreeIdUrl ?? idCree ?? undefined;
  const { currentUser } = useAuth();
  // Phase 66 — types de séance : menu du professeur + fenêtre « Gérer mes types »
  const typesSeance = useTypesSeance();
  const [showTypesProf, setShowTypesProf] = useState(false);
  const peutGererTypes = currentUser?.role === 'prof' && !!currentUser?.isPremium; // réservé Premium
  const navigate = useNavigate();
  const { toast } = useToast();
  // Phase 52 — paramètres de pré-remplissage d'une NOUVELLE séance
  //   ?date=YYYY-MM-DD&debut=HH:mm&fin=HH:mm  (bandeau « Aujourd'hui »)
  //   ?rubriqueId=…&titreId=…                 (titre cliqué dans une rubrique)
  const [searchParams] = useSearchParams();

  // États Phase 21
  const [cahier, setCahier]                   = useState<CahierTextes | null>(null);
  const [entreeOriginale, setEntreeOriginale] = useState<EntreeCahier | null>(null);
  const [form, setForm]                       = useState<EntreeFormData>(emptyForm());
  const [piecesJointes, setPiecesJointes]     = useState<PieceJointe[]>([]);
  const [loading, setLoading]                 = useState(true);
  const [saving, setSaving]                   = useState(false);
  const [uploadingFile, setUploadingFile]     = useState(false);
  // Progression (%) de l'envoi — utile pour les fichiers audio/vidéo plus lourds
  const [uploadProgress, setUploadProgress]   = useState(0);
  const [error, setError]                     = useState('');

  // États Phase 22 — médias enrichis
  const [liens, setLiens]           = useState<LienExterne[]>([]);
  const [ebooksLies, setEbooksLies] = useState<LienEbook[]>([]);
  // État Phase 23 — contenus IA
  const [contenuIA, setContenuIA]   = useState<LienContenuIA[]>([]);
  const [cahierRubriques, setCahierRubriques] = useState<string[]>([]);
  // Phase 29 — rubrique du cahier (RubriqueCahier)
  const [rubriqueId, setRubriqueId] = useState<string>('');
  // Phase 33 — titre sélectionné dans la rubrique
  const [titreId, setTitreId] = useState<string>('');
  // ★ 13/12/2026 — activités complémentaires (0 à 3), chacune avec son module et son titre
  const [activitesSec, setActivitesSec] = useState<ActiviteSecondaire[]>([]);

  // Feature 3 — Séances existantes (consultation sans quitter l'éditeur)
  const [autresEntrees, setAutresEntrees] = useState<EntreeCahier[]>([]);
  const [showSeances, setShowSeances] = useState(false);
  // Phase 34 — Organisation hiérarchique trimestre > mois > semaine
  //   null = racine (liste des trimestres), sinon descente dans un niveau.
  const [trimestreFiltre, setTrimestreFiltre] = useState<string | null>(null);
  const [moisFiltre, setMoisFiltre] = useState<string | null>(null);
  const [semaineFiltre, setSemaineFiltre] = useState<string | null>(null);
  // Séance affichée en modale plein écran (preview)
  const [seanceModaleId, setSeanceModaleId] = useState<string | null>(null);
  // ──────────────────────────────────────────────────────────
  // FEATURE 4 — Direction temporelle des « Autres séances »
  //   'toutes'       → antérieures + postérieures (défaut)
  //   'anterieures'  → séances dont la date < aujourd'hui 00:00
  //   'posterieures' → séances dont la date >= aujourd'hui 00:00
  // ──────────────────────────────────────────────────────────
  const [directionSeances, setDirectionSeances] =
    useState<'toutes' | 'anterieures' | 'posterieures'>('toutes');
  // ──────────────────────────────────────────────────────────
  // FEATURE 1 (côté prof) — Filtre « Titres réalisés uniquement »
  //   Si true : n'affiche que les séances dont le chapitre matche
  //   un TitreRubrique au statut 'acheve' dans une rubrique du cahier.
  // ──────────────────────────────────────────────────────────
  const [titresAchevesSeuls, setTitresAchevesSeuls] = useState<boolean>(false);
  // Feature 1 — Aperçu live
  const [showPreview, setShowPreview] = useState(false);
  // Aperçu pour les élèves : la leçon avec l'affichage exact de leur cahier
  const [apercuEleve, setApercuEleve] = useState(false);

  // Phase 34 + Phase 32 — Onglets du bloc "Contenu / Exercices / Quiz"
  //   'contenu'   = contenu de la leçon (champ `contenu`)
  //   'exercices' = exercices liés (exerciceJour + exerciceDomicile)
  //   'quiz'      = quiz rattachés à la séance (Phase 32)
  const [ongletContenu, setOngletContenu] = useState<'contenu' | 'exercices' | 'quiz'>('contenu');

  const isEdit = !!entreeId;

  // Charger les sous-rubriques configurables (admin) — lisible par tout utilisateur authentifié
  useEffect(() => {
    getDoc(doc(db, 'settings', 'platform'))
      .then(snap => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const rubs = data.cahierRubriques as string[] | undefined;
          const arr = Array.isArray(rubs) ? rubs : [];
          setCahierRubriques(arr.filter((r): r is string => typeof r === 'string' && r.trim().length > 0));
        }
      })
      .catch(() => {});
  }, []);

  // ── Chargement initial ────────────────────────────────────
  useEffect(() => {
    if (!cahierId) return;
    const fetch = async () => {
      setLoading(true);
      try {
        const cahierData = await getCahierById(cahierId);
        if (!cahierData) { navigate('/prof/cahiers?vue=liste'); return; }
        setCahier(cahierData);

        /* PHASE 40 — Mémoriser l'activité courante (cahier + séance)
           pour que la prochaine ouverture de Cahier de textes
           rebondisse directement sur cette dernière séance éditée. */
        try {
          localStorage.setItem(
            'pedaclic.cahier.lastActivity',
            JSON.stringify({
              cahierId,
              entreeId: entreeIdUrl || undefined,
              visitedAt: new Date().toISOString(),
            }),
          );
        } catch { /* localStorage indisponible : on ignore */ }

        if (entreeIdUrl) {
          const entreeData = await getEntreeById(entreeIdUrl);
          if (entreeData) {
            setEntreeOriginale(entreeData);
            setPiecesJointes(entreeData.piecesJointes || []);
            // Phase 22 — pré-remplissage médias enrichis
            setLiens(entreeData.liens ?? []);
            setEbooksLies(entreeData.ebooksLies ?? []);
            // Phase 23 — contenus IA
            setContenuIA(entreeData.contenuIA ?? []);
            const rubsCahier = cahierData.rubriques ?? [];
            let ridPhase29 = entreeData.rubriqueId ?? '';
            if (!ridPhase29 && rubsCahier.length > 0) {
              const resolu = resoudreRubriqueIdPourEntree(entreeData, rubsCahier);
              if (resolu) ridPhase29 = resolu;
            }
            setRubriqueId(ridPhase29);
            // ★ 13/12/2026 — activités complémentaires (absentes sur les anciennes séances)
            setActivitesSec(Array.isArray(entreeData.activitesSecondaires) ? entreeData.activitesSecondaires : []);
            setForm({
              date: entreeData.date.toDate().toISOString().slice(0, 10),
              heureDebut: entreeData.heureDebut || '',
              heureFin: entreeData.heureFin || '',
              chapitre: entreeData.chapitre,
              typeContenu: entreeData.typeContenu,
              typeInfo: entreeData.typeInfo ?? null, // Phase 66
              contenu: entreeData.contenu,
              objectifs: entreeData.objectifs || '',
              competences: entreeData.competences || [],
              rubrique: entreeData.rubrique || '',
              statut: entreeData.statut,
              motifAnnulation: entreeData.motifAnnulation || '',
              dateReport: entreeData.dateReport
                ? entreeData.dateReport.toDate().toISOString().slice(0, 10)
                : '',
              heureReport: entreeData.heureReport || '',
              notesPrivees: entreeData.notesPrivees || '',
              isMarqueEvaluation: entreeData.isMarqueEvaluation,
              typeEvaluation: entreeData.typeEvaluation || '',
              dateEvaluationPrevue: entreeData.dateEvaluationPrevue
                ? entreeData.dateEvaluationPrevue.toDate().toISOString().slice(0, 10)
                : '',
              statutEvaluation: entreeData.statutEvaluation || 'a_evaluer',
              // Phase 34 — charger les exercices liés (rétrocompat : chaînes vides si absents)
              exerciceJour:     entreeData.exerciceJour     ?? '',
              exerciceDomicile: entreeData.exerciceDomicile ?? '',
              // Phase 35 — échéance existante si persistée (null sinon)
              echeanceDomicile: entreeData.echeanceDomicile ?? null,
            });
          }
        } else {
          // ── Phase 52 — Pré-remplissage d'une nouvelle séance ──────────
          //   Chaque paramètre est VALIDÉ avant usage : une URL modifiée
          //   à la main ne peut pas injecter de valeur incohérente.
          const reDate  = /^\d{4}-\d{2}-\d{2}$/;
          const reHeure = /^\d{2}:\d{2}$/;
          const pDate  = searchParams.get('date') ?? '';
          const pDebut = searchParams.get('debut') ?? '';
          const pFin   = searchParams.get('fin') ?? '';
          const pRub   = searchParams.get('rubriqueId') ?? '';
          const pTitre = searchParams.get('titreId') ?? '';

          const rubrique = (cahierData.rubriques ?? []).find(r => r.id === pRub);
          const titre    = rubrique?.titres?.find(t => t.id === pTitre);
          if (rubrique) setRubriqueId(rubrique.id);
          if (titre) setTitreId(titre.id); // → le statut du titre sera mis à jour à l'enregistrement (Phase 33)

          if (reDate.test(pDate) || reHeure.test(pDebut) || titre) {
            // Séance future → statut « planifiée » plutôt que « réalisée »
            const aujourdHui = new Date().toISOString().slice(0, 10);
            setForm(f => ({
              ...f,
              ...(reDate.test(pDate)  ? { date: pDate } : {}),
              ...(reHeure.test(pDebut) ? { heureDebut: pDebut } : {}),
              ...(reHeure.test(pFin)   ? { heureFin: pFin } : {}),
              ...(titre ? { chapitre: titre.nom } : {}),
              ...(reDate.test(pDate) && pDate > aujourdHui ? { statut: 'planifie' as const } : {}),
            }));
          }
        }
      } finally {
        setLoading(false);
      }
    };
    fetch();
    // entreeIdUrl et non entreeId : créer la séance ne doit PAS relancer ce
    // chargement, qui remplacerait le texte en cours de saisie.
  }, [cahierId, entreeIdUrl]);

  // ── Feature 3 : Charger les séances existantes du cahier ──
  // Phase 47 : attend le cahier (son profId filtre la requête des séances)
  const profIdCahier = cahier?.profId;
  useEffect(() => {
    if (!cahierId || !profIdCahier) return;
    getEntreesByCahier(cahierId, profIdCahier).then(entries => {
      // Trier par date décroissante
      // ★ 13/12/2026 — jours du plus récent au plus ancien, heures croissantes dans un jour
      const sorted = [...entries].sort((a, b) => comparerSeancesAffichage(a, b, 'desc'));
      setAutresEntrees(sorted);
    }).catch(() => setAutresEntrees([]));
  }, [cahierId, profIdCahier]);

  // ── Feature 1 : Données de l'aperçu (mémoïsées) ──
  const previewData = useMemo(() => {
    const typeCfg = typesSeance.info(form.typeContenu, form.typeInfo); // Phase 66
    const statutCfg = STATUT_CONFIG[form.statut];
    const rubrique = cahier?.rubriques?.find(r => r.id === rubriqueId);
    return { typeCfg, statutCfg, rubrique };
  }, [form.typeContenu, form.typeInfo, form.statut, rubriqueId, cahier?.rubriques, typesSeance]);

  // ── Toggle compétence (Phase 21) ──────────────────────────
  const toggleCompetence = (comp: string) => {
    setForm(f => ({
      ...f,
      competences: f.competences.includes(comp)
        ? f.competences.filter(c => c !== comp)
        : [...f.competences, comp],
    }));
  };

  // ── Upload pièce jointe (Phase 21) ────────────────────────
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length || !currentUser?.uid || !cahierId) return;
    const file = e.target.files[0];
    // Limites par nature de fichier :
    //  • documents / images : 10 Mo (inchangé)
    //  • audio / vidéo     : < 50 Mo (plafond des règles Storage « cahiers/ »)
    const nomMin = file.name.toLowerCase();
    const estMedia = /^(audio|video)\//.test(file.type)
      || /\.(mp3|m4a|aac|wav|ogg|oga|opus|mp4|m4v|webm|mov)$/.test(nomMin);
    const tailleMax = estMedia ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size >= tailleMax) {
      toast.warning(estMedia
        ? 'Fichier audio/vidéo trop volumineux (max 50 Mo)'
        : 'Fichier trop volumineux (max 10 Mo)');
      e.target.value = '';
      return;
    }
    setUploadingFile(true);
    setUploadProgress(0);
    try {
      const piece = await uploadPieceJointe(currentUser.uid, cahierId, file, setUploadProgress);
      const newPieces = [...piecesJointes, piece];
      setPiecesJointes(newPieces);
      if (isEdit && entreeId && (entreeOriginale || idCree)) {
        await addPiecesJointes(entreeId, piecesJointes, [piece]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isNetworkErr = /réseau|network|timeout|quic|failed|err_/i.test(msg);
      toast.error(isNetworkErr
        ? 'Impossible d\'importer le fichier. Vérifiez votre connexion et réessayez.'
        : 'Erreur lors de l\'import du fichier. Réessayez.');
    } finally {
      setUploadingFile(false);
      setUploadProgress(0);
      e.target.value = '';
    }
  };

  // ── Supprimer pièce jointe (Phase 21) ────────────────────
  const handleDeletePiece = async (url: string) => {
    if (saving) return; // la liste des fichiers est en cours d'enregistrement
    if (!entreeId) {
      setPiecesJointes(prev => prev.filter(p => p.url !== url));
      return;
    }
    try {
      await deletePieceJointe(entreeId, piecesJointes, url);
      setPiecesJointes(prev => prev.filter(p => p.url !== url));
    } catch {
      toast.error('Erreur lors de la suppression du fichier.');
    }
  };

  // ★ 13/12/2026 — Cohérence chronologique de la journée saisie :
  //   séances du même jour (hors séance en cours d'édition, hors annulées/reportées),
  //   rang de la séance dans la journée et chevauchements éventuels.
  const infoJournee = useMemo(() => {
    if (!form.date) return null;
    const ici = { id: entreeId || '__nouvelle__', date: form.date, heureDebut: form.heureDebut, heureFin: form.heureFin, ordre: Number.MAX_SAFE_INTEGER };
    const jour = cleJourSeance(form.date);
    const memeJour = autresEntrees.filter((e) =>
      e.id !== entreeId && e.statut !== 'annule' && e.statut !== 'reporte' && cleJourSeance(e.date) === jour);
    const conflits = form.heureDebut ? memeJour.filter((e) => seChevauchent(ici, e)) : [];
    const triee = [...memeJour, ici].sort(comparerSeancesChrono);
    return { conflits, rang: triee.findIndex((x) => x.id === ici.id) + 1, total: triee.length };
  }, [form.date, form.heureDebut, form.heureFin, autresEntrees, entreeId]);

  // ── État d'enregistrement (★ 24/12/2026) ──────────────────
  //   Empreinte de ce qui est saisi, comparée à celle du dernier enregistrement :
  //   sert uniquement à afficher « Modifications non enregistrées ».
  //   (Les pièces jointes ont leur propre enregistrement.)
  const empreinte = useMemo(
    () => JSON.stringify([form, rubriqueId, titreId, activitesSec, liens, ebooksLies, contenuIA]),
    [form, rubriqueId, titreId, activitesSec, liens, ebooksLies, contenuIA]
  );
  const [empreinteEnregistree, setEmpreinteEnregistree] = useState<string | null>(null);
  const [heureEnregistrement, setHeureEnregistrement] = useState<string | null>(null);
  useEffect(() => {
    if (!loading) setEmpreinteEnregistree(prev => prev ?? empreinte); // référence : la séance telle que chargée
  }, [loading, empreinte]);
  const modifie = empreinteEnregistree !== null && empreinte !== empreinteEnregistree;

  const formRef = useRef<HTMLFormElement>(null);
  const enregistrementEnCours = useRef(false);  // évite un double envoi (clic + raccourci)
  const elevesPrevenus = useRef(false);         // au plus une notification par ouverture de l'éditeur
  const piecesARattacher = useRef(false);       // fichiers ajoutés avant la création de la séance

  /** Affiche l'erreur en bas du formulaire et en message flottant (visible partout dans la page) */
  const signalerErreur = (message: string) => { setError(message); toast.error(message); };

  // ── Enregistrer ───────────────────────────────────────────
  //   fermer = false : on reste dans l'éditeur, rien n'est rechargé
  //   fermer = true  : retour au cahier (comportement historique)
  const enregistrer = async (fermer: boolean) => {
    if (enregistrementEnCours.current) return;
    if (uploadingFile) { toast.warning('Un fichier est en cours d\'envoi : patientez avant d\'enregistrer.'); return; }
    if (!form.chapitre.trim()) { signalerErreur('Le titre de la leçon est obligatoire.'); return; }
    if (!form.date) { signalerErreur('La date est obligatoire.'); return; }
    if (!currentUser?.uid || !cahierId || !cahier) return;

    // Vérifier que le prof est bien propriétaire du cahier (évite erreurs Firestore)
    if (cahier.profId !== currentUser.uid) {
      signalerErreur('Vous n\'êtes pas le propriétaire de ce cahier. Enregistrement impossible.');
      return;
    }

    enregistrementEnCours.current = true;
    const empreinteEnvoyee = empreinte; // ce qui est tapé pendant l'envoi restera « non enregistré »
    setSaving(true);
    setError('');
    try {
      const rubriqueIdFirestore = resoudreRubriqueIdPourEntree(
        { rubriqueId: rubriqueId || undefined, rubrique: form.rubrique },
        cahier.rubriques ?? []
      );

      // ★ 13/12/2026 — activités complémentaires : on ne garde que les lignes
      // dont un titre est choisi, sans doublon ni répétition du titre principal,
      // et au plus MAX_ACTIVITES_SECONDAIRES.
      const activitesNettoyees: ActiviteSecondaire[] = [];
      activitesSec.forEach((a) => {
        const titre = (a.titre ?? '').trim().slice(0, 200);
        if (!titre) return;
        if (titre.toLowerCase() === form.chapitre.trim().toLowerCase()) return;
        if (activitesNettoyees.some((x) => x.titre.toLowerCase() === titre.toLowerCase())) return;
        if (activitesNettoyees.length >= MAX_ACTIVITES_SECONDAIRES) return;
        activitesNettoyees.push({ rubriqueId: a.rubriqueId || null, titreId: a.titreId || null, titre });
      });

      // ID de la séance enregistrée (notification des élèves, travaux à faire)
      let idSeance: string;

      // Phase 66 — copie du libellé / icône / couleur du type dans la séance :
      // élèves, PDF et collègues l'affichent même pour un type personnel.
      const formAvecType: EntreeFormData = { ...form, typeInfo: typesSeance.info(form.typeContenu, form.typeInfo) };

      if (isEdit && entreeId) {
        // Phase 21 — mise à jour base + Phase 22 — médias enrichis
        idSeance = entreeId;
        await updateEntree(entreeId, cahierId, formAvecType);
        // Reprise : la création avait réussi, mais pas le rattachement des fichiers
        if (piecesARattacher.current) {
          if (piecesJointes.length > 0) await addPiecesJointes(entreeId, [], piecesJointes);
          piecesARattacher.current = false;
        }
        // Phase 22 + Phase 29 : rubriqueId doit toujours être écrit en édition (sinon la progression reste « Sans rubrique »)
        await updateEntree(entreeId, {
          liens,
          ebooksLies,
          contenuIA,
          rubriqueId: rubriqueIdFirestore,
          activitesSecondaires: activitesNettoyees, // ★ 13/12/2026 (tableau vide = aucune)
        });
      } else {
        const newId = await createEntree(cahierId, currentUser.uid, formAvecType);
        idSeance = newId;
        // ★ 24/12/2026 — La séance existe : tout enregistrement suivant (même après
        // une erreur réseau plus bas) la met à jour au lieu d'en créer une autre.
        setIdCree(newId);
        piecesARattacher.current = piecesJointes.length > 0;
        // Adresse de la séance dans la barre du navigateur, SANS passer par le
        // routeur : navigate() rechargerait tout l'éditeur (Layout.tsx, key=pathname).
        window.history.replaceState(window.history.state, '', `/prof/cahiers/${cahierId}/modifier/${newId}`);
        try {
          localStorage.setItem('pedaclic.cahier.lastActivity',
            JSON.stringify({ cahierId, entreeId: newId, visitedAt: new Date().toISOString() }));
        } catch { /* localStorage indisponible : on ignore */ }
        // Pièces jointes uploadées avant création (Phase 21)
        if (piecesJointes.length > 0) {
          await addPiecesJointes(newId, [], piecesJointes);
          piecesARattacher.current = false;
        }
        const extras = {
          liens, ebooksLies, contenuIA, rubriqueId: rubriqueIdFirestore,
          // ★ 13/12/2026 — écrit seulement s'il y a au moins une activité
          ...(activitesNettoyees.length > 0 ? { activitesSecondaires: activitesNettoyees } : {}),
        };
        const hasExtras =
          activitesNettoyees.length > 0 ||
          liens.length > 0 ||
          ebooksLies.length > 0 ||
          contenuIA.length > 0 ||
          rubriqueId !== '' ||
          (cahier.rubriques?.length ?? 0) > 0;
        if (hasExtras) {
          await updateEntree(newId, extras);
        }
      }

      // Phase 54 — Notification des élèves (cahier partagé uniquement).
      // Lancée sans « await » : elle ne retarde ni ne bloque jamais l'enregistrement.
      // ★ 24/12/2026 — Une seule fois par ouverture de l'éditeur : enregistrer
      // souvent n'envoie pas plus de notifications qu'avant.
      if (!elevesPrevenus.current) {
        elevesPrevenus.current = true;
        void notifierElevesSeance({
          entreeId: idSeance,
          cahierId,
          chapitre: form.chapitre,
          statut:   form.statut,
          date:     form.date ? new Date(`${form.date}T00:00:00`) : null,
          nature:   isEdit ? 'mise_a_jour' : 'creation',
        });
      }

      // Recalcule le compteur de séances réalisées sur le cahier
      const toutesEntrees = await getEntreesByCahier(cahierId, cahier.profId); // Phase 47
      const nbRealise = toutesEntrees.filter(e => e.statut === 'realise').length;
      await updateCahier(cahierId, { nombreSeancesRealise: nbRealise });
      // Colonne de droite et contrôle des chevauchements à jour sans recharger
      setAutresEntrees([...toutesEntrees].sort((a, b) => comparerSeancesAffichage(a, b, 'desc')));

      // Phase 35 — Synchronisation auto des Travaux à faire depuis l'exercice à domicile.
      // Non bloquant : une erreur ici n'annule pas la sauvegarde de la séance.
      // ★ 24/12/2026 — identifiant exact (avant : recherche par titre et date, qui
      // pouvait désigner une autre séance du même jour portant le même titre).
      {
        const rubriqueObj = cahier.rubriques?.find((r) => r.id === rubriqueIdFirestore);
        await upsertTravailDepuisExerciceDomicile({
          seanceId:          idSeance,
          chapitre:          form.chapitre,
          exerciceDomicile:  form.exerciceDomicile,
          echeanceDomicile:  form.echeanceDomicile ?? null,
          cahier: {
            id:         cahier.id,
            profId:     cahier.profId,
            matiere:    cahier.matiere,
            groupeIds:  cahier.groupeIds ?? [],
            groupeNoms: cahier.groupeNoms ?? [],
          },
          rubriqueId:        rubriqueIdFirestore || null,
          rubriqueNom:       rubriqueObj?.nom || null,
        });
      }

      // Phase 33 — Mettre à jour le statut du titre sélectionné
      // ★ 13/12/2026 — étendu aux activités complémentaires. Toutes les
      // modifications partent en UNE seule écriture du cahier : des appels
      // successifs à modifierRubrique() avec la même liste de départ
      // écraseraient les changements précédents.
      if (cahier.rubriques && cahier.rubriques.length > 0) {
        const nouveauStatut: StatutTitre =
          form.statut === 'realise' ? 'acheve' : form.statut === 'planifie' ? 'en_cours' : 'non_commence';
        const cibles: { rubriqueId: string; titreId: string }[] = [];
        if (titreId && rubriqueId) cibles.push({ rubriqueId, titreId });
        activitesNettoyees.forEach((a) => {
          if (a.rubriqueId && a.titreId) cibles.push({ rubriqueId: a.rubriqueId, titreId: a.titreId });
        });
        // Rubriques relues juste avant d'écrire : l'éditeur peut rester ouvert
        // longtemps, une modification faite entre-temps ne doit pas être écrasée.
        const rubriquesActuelles = cibles.length > 0
          ? ((await getCahierById(cahierId))?.rubriques ?? cahier.rubriques)
          : cahier.rubriques;
        let aChange = false;
        const rubriquesMaj = rubriquesActuelles.map((r) => {
          const ids = cibles.filter((c) => c.rubriqueId === r.id).map((c) => c.titreId);
          if (ids.length === 0 || !r.titres) return r;
          const titresMaj = r.titres.map((t) => {
            if (ids.includes(t.id) && t.statut !== nouveauStatut) { aChange = true; return { ...t, statut: nouveauStatut }; }
            return t;
          });
          return { ...r, titres: titresMaj };
        });
        if (aChange) {
          if (cibles.length === 1) {
            // Cas historique (un seul titre) : même appel qu'avant
            const r = rubriquesMaj.find((x) => x.id === cibles[0].rubriqueId);
            if (r?.titres) await modifierRubrique(cahierId, rubriquesActuelles, r.id, { titres: r.titres });
          } else {
            await updateCahier(cahierId, { rubriques: rubriquesMaj });
          }
          setCahier(c => (c ? { ...c, rubriques: rubriquesMaj } : c));
        }
      }

      setEmpreinteEnregistree(empreinteEnvoyee);
      setHeureEnregistrement(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      if (fermer) navigate(`/prof/cahiers/${cahierId}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      signalerErreur('Erreur : ' + msg);
    } finally {
      enregistrementEnCours.current = false;
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void enregistrer(false);
  };

  /** Hors du bouton d'envoi : même contrôle des champs obligatoires que le navigateur */
  const validerEtEnregistrer = (fermer: boolean) => {
    if (formRef.current && !formRef.current.reportValidity()) return;
    void enregistrer(fermer);
  };

  // Raccourci Ctrl+S (⌘+S sur Mac) : enregistre sur place
  const raccourciRef = useRef(validerEtEnregistrer);
  useEffect(() => { raccourciRef.current = validerEtEnregistrer; });
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 's') return;
      e.preventDefault(); // pas de fenêtre « Enregistrer la page » du navigateur
      if (!e.repeat) raccourciRef.current(false);
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, []);

  // ─────────────────────────────────────────────────────────
  if (loading) return <SkeletonDashboard />;
  if (!cahier) return null;

  return (
    <div className="entree-editor-page">
      {/* ── Fil d'Ariane ── */}
      <Breadcrumbs items={[
        // Phase 40 — `?vue=liste` pour bypasser l'auto-redirection
        // « ouvrir sur la dernière activité » : depuis le breadcrumb,
        // l'utilisateur veut explicitement la liste de tous ses cahiers.
        { label: 'Cahiers de textes', path: '/prof/cahiers?vue=liste' },
        { label: cahier.titre || 'Cahier', path: `/prof/cahiers/${cahierId}` },
        { label: isEdit ? 'Modifier la séance' : 'Nouvelle séance' },
      ]} />

      {/* ── En-tête ── */}
      <div className="editor-header">
        <button
          type="button"
          className="editor-retour"
          onClick={() => navigate(`/prof/cahiers/${cahierId}`)}
          title="Retour au cahier"
          aria-label="Retour au cahier"
        >
          ←
        </button>
        <div>
          <h1>{isEdit ? 'Modifier la séance' : 'Nouvelle séance'}</h1>
          <p>{cahier.titre}, {cahier.matiere}</p>
        </div>
        {/* Phase 58 — lien direct : uniquement pour une séance déjà
            enregistrée (une nouvelle séance n'a pas encore d'ID). */}
        {isEdit && entreeId && (
          <div style={{ marginLeft: 'auto' }}>
            <BoutonLienSeance entreeId={entreeId} variante="bouton" />
          </div>
        )}
      </div>

      <div className="editor-layout">
      <form ref={formRef} onSubmit={handleSubmit} className="editor-layout__form">
        {/* ── Informations de base (Phase 21 — inchangé) ── */}
        <section className="seance-champs" aria-label="Informations de la séance">
          <div className="form-row">
            <div className="form-group seance-champ--tiers seance-champ--date">
              <label className="form-label">Date *</label>
              <input type="date" className="form-input" value={form.date}
                onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
            </div>
            <div className="form-group seance-champ--tiers">
              <label className="form-label">Début</label>
              <input type="time" className="form-input" value={form.heureDebut}
                onChange={e => setForm(f => ({ ...f, heureDebut: e.target.value }))} />
            </div>
            <div className="form-group seance-champ--tiers">
              <label className="form-label">Fin</label>
              <input type="time" className="form-input" value={form.heureFin}
                onChange={e => setForm(f => ({ ...f, heureFin: e.target.value }))} />
            </div>
          </div>

          {/* ★ 13/12/2026 — Cohérence chronologique (information seulement, n'empêche pas l'enregistrement) */}
          {infoJournee && infoJournee.conflits.length > 0 && (
            <div className="editor-alerte-horaire" role="status">
              <strong>Chevauchement :</strong>{' '}
              {infoJournee.conflits.map(e => `« ${e.chapitre} » (${e.heureDebut}${e.heureFin ? ` → ${e.heureFin}` : ''})`).join(', ')}
              {' '}est déjà prévue ce jour-là. Vous pouvez enregistrer quand même.
            </div>
          )}

          {/* Phase 29 — Rubrique (progression). Placée avant le titre : c'est elle
              qui détermine les titres proposés. */}
          {cahier?.rubriques && cahier.rubriques.length > 0 && (
            <div className="entree-form-field form-group">
              <label htmlFor="entree-rubrique" className="form-label">
                Rubrique
              </label>
              <select
                id="entree-rubrique"
                value={rubriqueId}
                onChange={e => setRubriqueId(e.target.value)}
                className="form-select entree-rubrique-select"
                /* Liseré de la couleur de la rubrique choisie */
                style={rubriqueId ? { borderLeft: `10px solid ${couleurCahier(cahier.rubriques.find(x => x.id === rubriqueId)?.couleur ?? '#64748b')}` } : undefined}
                title="La rubrique choisie compte dans la progression du cahier"
              >
                <option value="">Sans rubrique</option>
                {cahier.rubriques.map(r => (
                  <option key={r.id} value={r.id}>{r.nom}</option>
                ))}
              </select>
            </div>
          )}

          <div className={`form-group${cahier.rubriques?.length ? '' : ' seance-champ--large'}`}>
            <label className="form-label">Titre de la leçon *</label>
            {(() => {
              const rubSel = cahier?.rubriques?.find(r => r.id === rubriqueId);
              const titresDispos = rubSel?.titres ?? [];
              if (titresDispos.length > 0) {
                return (
                  <>
                    <select
                      className="form-select"
                      value={titreId}
                      onChange={e => {
                        const tid = e.target.value;
                        setTitreId(tid);
                        const titre = titresDispos.find(t => t.id === tid);
                        if (titre) setForm(f => ({ ...f, chapitre: titre.nom }));
                      }}
                    >
                      <option value="">Choisir un titre</option>
                      {titresDispos.map(t => {
                        const cfg = STATUT_TITRE_CONFIG[t.statut];
                        return (
                          <option key={t.id} value={t.id}>
                            {t.nom} ({cfg.label.toLowerCase()})
                          </option>
                        );
                      })}
                    </select>
                    <input className="form-input" style={{ marginTop: '0.4rem' }}
                      placeholder="Ou saisissez un titre libre"
                      value={form.chapitre}
                      onChange={e => { setForm(f => ({ ...f, chapitre: e.target.value })); setTitreId(''); }}
                    />
                  </>
                );
              }
              return (
                <input className="form-input"
                  placeholder="Ex: Chapitre 3 — Les fonctions affines"
                  value={form.chapitre}
                  onChange={e => setForm(f => ({ ...f, chapitre: e.target.value }))} required />
              );
            })()}
          </div>

          {/* ══════════════════════════════════════════════════════
              ★ 13/12/2026 — ACTIVITÉS COMPLÉMENTAIRES
              Une séance peut dérouler plusieurs activités : le titre
              principal ci-dessus reste le « chapitre » de la séance ;
              chaque activité ajoutée ici a son propre module et son titre.
              Affiché seulement si le cahier possède des modules avec titres.
              ══════════════════════════════════════════════════════ */}
          {(cahier?.rubriques ?? []).some(r => (r.titres?.length ?? 0) > 0) && (
            <div className="activites-sec">
              {activitesSec.length > 0 && (
                <div className="activites-sec__titre">
                  Activités complémentaires <small>({MAX_ACTIVITES_SECONDAIRES} au plus)</small>
                </div>
              )}

              {activitesSec.map((a, idx) => {
                const rub = cahier?.rubriques?.find(r => r.id === a.rubriqueId);
                const titres = rub?.titres ?? [];
                return (
                  <div className="activites-sec__ligne" key={idx}>
                    {/* Module de l'activité */}
                    <select
                      className="form-select"
                      aria-label={`Module de l'activité ${idx + 1}`}
                      value={a.rubriqueId ?? ''}
                      onChange={e => {
                        const rid = e.target.value || null;
                        setActivitesSec(l => l.map((x, i) => i === idx ? { rubriqueId: rid, titreId: null, titre: '' } : x));
                      }}
                    >
                      <option value="">Rubrique</option>
                      {(cahier?.rubriques ?? []).filter(r => (r.titres?.length ?? 0) > 0).map(r => (
                        <option key={r.id} value={r.id}>{r.nom}</option>
                      ))}
                    </select>

                    {/* Titre de l'activité (dans le module choisi) */}
                    <select
                      className="form-select"
                      aria-label={`Titre de l'activité ${idx + 1}`}
                      value={a.titreId ?? ''}
                      disabled={!rub}
                      onChange={e => {
                        const t = titres.find(x => x.id === e.target.value);
                        setActivitesSec(l => l.map((x, i) => i === idx
                          ? { ...x, titreId: t?.id ?? null, titre: t?.nom ?? '' } : x));
                      }}
                    >
                      <option value="">Titre</option>
                      {titres.map(t => (
                        <option key={t.id} value={t.id}>{t.nom}</option>
                      ))}
                      {/* Titre enregistré qui n'existe plus dans le module : on le garde visible */}
                      {a.titreId && !titres.some(t => t.id === a.titreId) && (
                        <option value={a.titreId}>{a.titre}</option>
                      )}
                    </select>

                    <button
                      type="button"
                      className="activites-sec__retirer"
                      aria-label={`Retirer l'activité ${idx + 1}`}
                      title="Retirer cette activité"
                      onClick={() => setActivitesSec(l => l.filter((_, i) => i !== idx))}
                    ><X size={18} aria-hidden="true" /></button>
                  </div>
                );
              })}

              {activitesSec.length < MAX_ACTIVITES_SECONDAIRES && (
                <button
                  type="button"
                  className="activites-sec__ajouter"
                  onClick={() => setActivitesSec(l => [...l, { rubriqueId: rubriqueId || null, titreId: null, titre: '' }])}
                >
                  <Plus size={18} aria-hidden="true" /> Ajouter une activité complémentaire
                </button>
              )}
              {activitesSec.length > 0 && (
                <p className="activites-sec__aide">
                  Le titre de chaque activité passe « En cours » ou « Achevé » comme le titre principal.
                  Seule la rubrique principale compte dans la progression.
                </p>
              )}
            </div>
          )}

          <div className="form-row">
            <div className="form-group">
              {/* Phase 66 — libellé + lien « Gérer mes types… » (Premium) */}
              <div className="ts-label-ligne">
                <label className="form-label" htmlFor="type-seance">Type de séance</label>
                {peutGererTypes && (
                  <button type="button" className="ts-gerer" onClick={() => setShowTypesProf(true)}>Gérer mes types</button>
                )}
              </div>
              {(() => {
                // Menu : types communs actifs non masqués par le professeur, puis ses types.
                // La valeur de la séance reste toujours proposée (même masquée ou supprimée).
                const m = optionsMenu(typesSeance.communs, peutGererTypes ? typesSeance.perso : [],
                  peutGererTypes ? typesSeance.masques : [], form.typeContenu, form.typeInfo);
                return (
                  <select id="type-seance" className="form-select" value={form.typeContenu}
                    onChange={e => setForm(f => ({ ...f, typeContenu: e.target.value as TypeContenu, typeInfo: null }))}>
                    {m.actuelHorsListe && (
                      <option value={m.actuelHorsListe.cle}>{m.actuelHorsListe.label} (actuel)</option>
                    )}
                    {m.perso.length > 0 ? (
                      <>
                        <optgroup label="Types communs">
                          {m.communs.map(t => <option key={t.cle} value={t.cle}>{t.label}</option>)}
                        </optgroup>
                        <optgroup label="Mes types">
                          {m.perso.map(t => <option key={t.cle} value={t.cle}>{t.label}</option>)}
                        </optgroup>
                      </>
                    ) : m.communs.map(t => <option key={t.cle} value={t.cle}>{t.label}</option>)}
                  </select>
                );
              })()}
              {showTypesProf && currentUser && (
                <TypesSeanceProfModal profId={currentUser.uid} onClose={() => setShowTypesProf(false)} />
              )}
            </div>
            {cahierRubriques.length > 0 && !(cahier?.rubriques && cahier.rubriques.length > 0) && (
              <div className="form-group">
                <label className="form-label">Sous-rubrique <span className="entree-form-hint">(admin)</span></label>
                <select className="form-select" value={form.rubrique}
                  onChange={e => setForm(f => ({ ...f, rubrique: e.target.value }))}>
                  <option value="">— Aucune —</option>
                  {cahierRubriques.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Statut</label>
              <select className="form-select" value={form.statut}
                onChange={e => setForm(f => ({ ...f, statut: e.target.value as StatutSeance }))}>
                {Object.entries(STATUT_CONFIG).map(([k, cfg]) => (
                  <option key={k} value={k}>{cfg.label}</option>
                ))}
              </select>
            </div>
          </div>

          {form.statut === 'annule' && (
            <div className="form-group seance-champ--large">
              <label className="form-label">Motif d'annulation</label>
              <input className="form-input" placeholder="Ex: Grève enseignants, sortie scolaire..."
                value={form.motifAnnulation}
                onChange={e => setForm(f => ({ ...f, motifAnnulation: e.target.value }))} />
            </div>
          )}

          {/* Report de séance : on associe désormais une indication horaire
              précise (heure) à la nouvelle date, pour que la séance reportée
              soit reprogrammée sans ambiguïté côté prof comme côté élève. */}
          {form.statut === 'reporte' && (
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Nouvelle date (report)</label>
                <input type="date" className="form-input" value={form.dateReport}
                  onChange={e => setForm(f => ({ ...f, dateReport: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Nouvelle heure (report)</label>
                <input type="time" className="form-input" value={form.heureReport}
                  onChange={e => setForm(f => ({ ...f, heureReport: e.target.value }))} />
              </div>
            </div>
          )}
        </section>

        {/* ══════════════════════════════════════════════════════
            Phase 34 — Contenu pédagogique + Exercices (tabbed)
            Deux onglets dans un même bloc "Cahier de textes" :
              • Contenu de la leçon      → champ `contenu`
              • Exercices liés à la leçon → 2 sous-blocs :
                  - Exercice du jour (exercice d'application)
                  - Exercice à domicile
            ═══════════════════════════════════════════════════════ */}
        {/* La page du cahier : tranche tissée de la couleur du cahier, marge rouge */}
        <section
          className={`seance-page${couleurCahier(cahier.couleur) === '#1e2470' ? ' seance-page--indigo' : ''}`}
          style={{ '--c-tranche': couleurCahier(cahier.couleur) } as React.CSSProperties}
          aria-label="Contenu de la séance"
        >

          {/* Barre d'onglets */}
          <div className="cahier-contenu-tabs" role="tablist" aria-label="Type de contenu à saisir">
            <button
              type="button"
              role="tab"
              aria-selected={ongletContenu === 'contenu'}
              className={`cahier-contenu-tab ${ongletContenu === 'contenu' ? 'cahier-contenu-tab--actif' : ''}`}
              onClick={() => setOngletContenu('contenu')}
            >
              Contenu de la leçon
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ongletContenu === 'exercices'}
              className={`cahier-contenu-tab ${ongletContenu === 'exercices' ? 'cahier-contenu-tab--actif' : ''}`}
              onClick={() => setOngletContenu('exercices')}
            >
              Exercices
              {/* Pastille de présence : indique à l'enseignant qu'au moins un exercice est déjà renseigné */}
              {(form.exerciceJour || form.exerciceDomicile) && (
                <span className="cahier-contenu-tab-dot" aria-hidden="true" />
              )}
            </button>
            {/* Phase 32 — Onglet Quiz */}
            <button
              type="button"
              role="tab"
              aria-selected={ongletContenu === 'quiz'}
              className={`cahier-contenu-tab ${ongletContenu === 'quiz' ? 'cahier-contenu-tab--actif' : ''}`}
              onClick={() => setOngletContenu('quiz')}
              title={!isEdit ? 'Enregistrez d’abord la séance pour rattacher un quiz' : undefined}
            >
              Quiz
              {isEdit && (entreeOriginale?.quizIds?.length ?? 0) > 0 && (
                <span className="cahier-contenu-tab-dot" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* ── Onglet 1 : Contenu de la leçon ── */}
          {ongletContenu === 'contenu' && (
            <div className="form-group" role="tabpanel" aria-label="Contenu de la leçon">
              <RichTextEditor
                className="rte-wrapper--page"
                /* Titre de la leçon à la plume, repris du champ « Titre » */
                entete={
                  <p className={`seance-page__titre ecriture-cursive${form.chapitre.trim() ? '' : ' seance-page__titre--vide'}`} aria-hidden="true">
                    {form.chapitre.trim() || 'Titre de la leçon'}
                  </p>
                }
                value={form.contenu}
                onChange={html => setForm(f => ({ ...f, contenu: html }))}
                placeholder="Décrivez le contenu enseigné, les exemples traités, les formules vues (titres, listes, tableaux…)"
                minHeight={250}
              />
            </div>
          )}

          {/* ── Onglet 2 : Exercices liés à la leçon ── */}
          {ongletContenu === 'exercices' && (
            <div role="tabpanel" aria-label="Exercices liés à la leçon" className="cahier-exercices-panel">
              {/* Sous-bloc 1 : Exercice du jour (exercice d'application) */}
              <div className="form-group cahier-exercice-bloc">
                <div className="cahier-exercice-entete">
                  <div>
                    <label className="form-label" htmlFor="exo-jour">
                      Exercice du jour
                      <span className="cahier-exercice-hint">(exercice d'application)</span>
                    </label>
                    <p className="cahier-exercice-desc">
                      Exercices résolus ou proposés pendant la séance pour consolider les notions.
                    </p>
                  </div>
                </div>
                <RichTextEditor
                  value={form.exerciceJour ?? ''}
                  onChange={html => setForm(f => ({ ...f, exerciceJour: html }))}
                  placeholder="Exemple : calculer, compléter, démontrer, traduire en français…"
                  minHeight={160}
                />
              </div>

              {/* Sous-bloc 2 : Exercice à domicile */}
              <div className="form-group cahier-exercice-bloc">
                <div className="cahier-exercice-entete">
                  <div>
                    <label className="form-label" htmlFor="exo-maison">
                      Exercice à domicile
                      <span className="cahier-exercice-hint">(à faire à la maison)</span>
                    </label>
                    <p className="cahier-exercice-desc">
                      Travail à la maison, préparation pour la prochaine séance, devoirs à rendre…
                    </p>
                  </div>
                </div>
                <RichTextEditor
                  value={form.exerciceDomicile ?? ''}
                  onChange={html => setForm(f => ({ ...f, exerciceDomicile: html }))}
                  placeholder="Consignes, énoncés, numéros d'exercices du manuel, date de remise attendue…"
                  minHeight={160}
                />
                {/* Phase 35 — Échéancier (date + heure) : si défini, génère
                    automatiquement un TravailAFaire pour chaque groupe du cahier. */}
                <EcheanceDomicilePicker
                  valeur={form.echeanceDomicile ?? null}
                  onChange={(v) => setForm((f) => ({ ...f, echeanceDomicile: v }))}
                />
              </div>
            </div>
          )}

          {/* ── Onglet 3 : Quiz rattachés à la séance (Phase 32) ── */}
          {ongletContenu === 'quiz' && (
            <OngletQuizSeance
              seanceId={entreeId ?? null}
              cahierId={cahierId ?? ''}
              profId={currentUser?.uid ?? ''}
              groupeIdParDefaut={cahier?.groupeIds?.[0] ?? null}
              titreSeance={form.chapitre}
            />
          )}

        </section>

        <section className="seance-objectifs" aria-label="Objectifs et compétences">
          <div className="form-group">
            <label className="form-label">Objectifs pédagogiques</label>
            <textarea className="form-textarea"
              placeholder="Ex: L'élève sera capable de résoudre une équation du second degré..."
              value={form.objectifs}
              onChange={e => setForm(f => ({ ...f, objectifs: e.target.value }))} rows={2} />
          </div>

          <div className="form-group">
            <label className="form-label">Compétences visées</label>
            <div className="competences-container">
              {COMPETENCES_PREDEFINIES.map(comp => (
                <button key={comp} type="button"
                  className={`competence-tag ${form.competences.includes(comp) ? 'selected' : ''}`}
                  aria-pressed={form.competences.includes(comp)}
                  onClick={() => toggleCompetence(comp)}>
                  {comp}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ══ Phase 42 — Rangée de tuiles (après la saisie du cahier de textes).
             Signet · Pièces jointes · Notes privées côte à côte ; elles passent
             à la ligne d'elles-mêmes quand la place manque (flex-wrap).
             Voir « PHASE 42 » dans CahierTextes.css. ══ */}
        <section className="complements" aria-label="Compléments">
        <h2>Compléments</h2>
        {/* ── Signet d'évaluation (Phase 21 — inchangé) ── */}
        <div className="complement">
          <div className="signet-section">
            <div className="signet-toggle"
              role="switch"
              aria-checked={form.isMarqueEvaluation}
              aria-label="Marquer pour évaluation"
              tabIndex={0}
              onKeyDown={e => {
                // Au clavier : Espace ou Entrée, comme un clic
                if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.currentTarget.click(); }
              }}
              onClick={() => setForm(f => ({ ...f, isMarqueEvaluation: !f.isMarqueEvaluation }))}>
              <div className={`toggle-switch ${form.isMarqueEvaluation ? 'on' : ''}`} />
              <div>
                <strong>Signet d'évaluation</strong>
                <p>Marquer ce contenu : il sera évalué plus tard.</p>
              </div>
            </div>

            {form.isMarqueEvaluation && (
              <div className="signet-champs">
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Type d'évaluation</label>
                    <select className="form-select" value={form.typeEvaluation}
                      onChange={e => setForm(f => ({ ...f, typeEvaluation: e.target.value as TypeEvaluation }))}>
                      <option value="">Choisir...</option>
                      {Object.entries(TYPE_EVAL_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Date prévue d'évaluation</label>
                    <input type="date" className="form-input" value={form.dateEvaluationPrevue}
                      onChange={e => setForm(f => ({ ...f, dateEvaluationPrevue: e.target.value }))} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Pièces jointes (Phase 21 — inchangé) ── */}
        <div className="complement complement--ligne">
          <div>
            <strong>Pièces jointes</strong>
            <p>PDF, image ou document jusqu'à 10 Mo, audio ou vidéo jusqu'à 50 Mo.</p>
          </div>
          {piecesJointes.length > 0 && (
            <div className="pieces-jointes-list">
              {piecesJointes.map(p => {
                // Nature du fichier (MIME, MediaType 'audio'/'video' ou extension)
                const t = (p.mimeType || p.type || '').toLowerCase();
                const ext = (p.nom.split('.').pop() || '').toLowerCase();
                const estAudio = t.startsWith('audio') || ['mp3','m4a','aac','wav','ogg','oga','opus'].includes(ext);
                const estVideo = !estAudio && (t.startsWith('video') || ['mp4','m4v','webm','mov'].includes(ext));
                return (
                <div key={p.url} className="piece-jointe-bloc">
                <div className="piece-jointe-item">
                  <span>{estAudio ? '🎵' : estVideo ? '🎬' : '📄'}</span>
                  {/* Ouverture authentifiée (URL blob:) — l'URL Storage n'est plus publique.
                      Bouton stylé comme un lien ; title : nom complet au survol. */}
                  <button
                    type="button"
                    className="piece-jointe-lien"
                    title={p.nom}
                    onClick={() =>
                      ouvrirFichierProtege(p.url).catch(() =>
                        alert("Impossible d'ouvrir ce fichier (accès refusé ou connexion indisponible).")
                      )
                    }
                  >
                    {p.nom}
                  </button>
                  <span style={{ color: '#9ca3af', fontSize: '0.75rem' }}>
                    ({Math.round((p.taille ?? 0) / 1024)} Ko)
                  </span>
                  <button type="button" onClick={() => handleDeletePiece(p.url)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', marginLeft: 'auto' }}>
                    ✕
                  </button>
                </div>
                {/* Lecteur intégré : le professeur réécoute / revoit le média sans quitter l'éditeur.
                    preload limité pour épargner les connexions lentes. */}
                {/* Chargement authentifié, au clic « ▶ Lire » */}
                {estAudio && (
                  <LecteurMediaProtege url={p.url} type="audio" mimeType={p.mimeType}
                    taille={p.taille} className="piece-jointe-player" />
                )}
                {estVideo && (
                  <LecteurMediaProtege url={p.url} type="video" mimeType={p.mimeType}
                    taille={p.taille} className="piece-jointe-player piece-jointe-player--video" />
                )}
                </div>
                );
              })}
            </div>
          )}
          <label className="upload-zone">
            {uploadingFile
              ? `Envoi en cours... ${uploadProgress > 0 ? uploadProgress + ' %' : ''}`
              : 'Ajouter un fichier'}
            <input type="file" style={{ display: 'none' }}
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.ppt,.pptx,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.mp4,.m4v,.webm,.mov,audio/*,video/*"
              onChange={handleFileUpload} disabled={uploadingFile || saving} />
          </label>
        </div>

        {/* ── PHASE 22 : Ressources enrichies ── */}
          <div className="complements__ressources">
          {/* Liens externes (vidéos, articles, exercices) */}
          <LienExterneEditor liens={liens} onChange={setLiens} />

          {/* Ebooks de la bibliothèque */}
          <EbookSelector ebooksLies={ebooksLies} onChange={setEbooksLies} />

          {/* Contenus générés par l'IA */}
          <ContenuIASelector
            userId={currentUser!.uid}
            contenuIA={contenuIA}
            onChange={setContenuIA}
          />
          </div>
        {/* ── Notes privées (Phase 21 — inchangé) ── */}
        <div className="complement">
          <strong>Notes privées</strong>
          <p>Visibles par vous seul.</p>
          <textarea className="form-textarea"
            placeholder="Notes personnelles (non visibles par l'administration)..."
            value={form.notesPrivees}
            onChange={e => setForm(f => ({ ...f, notesPrivees: e.target.value }))} rows={3} />
        </div>
        </section>

        {/* ── Erreur + Boutons ── */}
        {error && (
          <div style={{ color: '#dc2626', background: '#fee2e2', padding: '0.75rem 1rem', borderRadius: 8, marginBottom: '1rem', fontSize: '0.85rem' }}>
            {error}
          </div>
        )}

        {/* Phase 42 — Barre d'actions collante : reste visible en bas de l'écran
             pendant la saisie (plus besoin de descendre pour enregistrer). */}
        <div className="editor-actions-bar">
          {/* notifierElevesSeance : cahier partagé uniquement */}
          {cahier.isPartage && (
            <span className="editor-actions-bar__info">Cahier partagé : les élèves sont prévenus une seule fois, au premier enregistrement.</span>
          )}
          {/* ★ 24/12/2026 — État de l'enregistrement, annoncé aussi aux lecteurs d'écran */}
          <span
            role="status"
            className={`editor-actions-bar__etat${!saving && !modifie && heureEnregistrement ? ' editor-actions-bar__etat--ok' : ''}`}
          >
            {saving ? 'Enregistrement…'
              : modifie ? 'Modifications non enregistrées'
              : heureEnregistrement ? `Enregistré à ${heureEnregistrement}` : ''}
          </span>
          <button type="button" className="btn-secondary"
            onClick={() => navigate(`/prof/cahiers/${cahierId}`)}>
            {heureEnregistrement && !modifie ? 'Fermer' : 'Annuler'}
          </button>
          {/* Enregistre puis revient au cahier (comportement historique) */}
          <button type="button" className="btn-secondary" disabled={saving || uploadingFile}
            onClick={() => validerEtEnregistrer(true)}>
            Enregistrer et fermer
          </button>
          {/* Enregistre et reste dans l'éditeur */}
          <button type="submit" className="btn-primary" disabled={saving || uploadingFile}
            title="Enregistrer sans quitter la page (Ctrl+S ou ⌘+S)">
            Enregistrer
          </button>
        </div>
      </form>

      {/* ── Sidebar flottante : Aperçu + Séances existantes ── */}
      <aside className="editor-layout__sidebar">

        {/* Rang de la séance dans la journée (information) */}
        {infoJournee && infoJournee.total > 1 && form.heureDebut && infoJournee.conflits.length === 0 && (
          <div className="editor-card sidebar-panel">
            <span className="editor-section-title">Ce jour-là</span>
            <p className="editor-info-horaire">
              Cette séance {isEdit ? 'est' : 'sera'} la {infoJournee.rang}<sup>{infoJournee.rang === 1 ? 're' : 'e'}</sup> sur {infoJournee.total} de la journée.
            </p>
          </div>
        )}

        {/* Aperçu pour les élèves : leur affichage, sans notes privées ni statut */}
        <div className="editor-card sidebar-panel">
          <span className="editor-section-title">Aperçu pour les élèves</span>
          <p>La leçon telle qu'elle apparaîtra dans leur cahier, sans rien enregistrer.</p>
          <button type="button" className="btn-secondary editor-apercu-eleve" disabled={!cahier} onClick={() => setApercuEleve(true)}>
            Afficher l'aperçu
          </button>
        </div>
        {apercuEleve && cahier && (
          <ApercuSeanceEleve
            cahier={cahier}
            onFermer={() => setApercuEleve(false)}
            entree={{
              id: entreeId ?? ID_NOUVELLE_SEANCE,
              cahierId: cahier.id,
              profId: cahier.profId,
              date: Timestamp.fromDate(form.date ? new Date(`${form.date}T00:00:00`) : new Date()),
              heureDebut: form.heureDebut,
              heureFin: form.heureFin,
              chapitre: form.chapitre || 'Titre de la séance',
              typeContenu: form.typeContenu,
              contenu: form.contenu,
              objectifs: form.objectifs,
              statut: form.statut,
              isMarqueEvaluation: form.isMarqueEvaluation,
              ordre: 0,
              createdAt: Timestamp.now(),
              updatedAt: Timestamp.now(),
              exerciceJour: form.exerciceJour,
              exerciceDomicile: form.exerciceDomicile,
              echeanceDomicile: form.echeanceDomicile ?? null,
              rubriqueId: rubriqueId || null,
              activitesSecondaires: activitesSec.filter(a => a.titre?.trim()),
              piecesJointes, liens, ebooksLies,
            }}
          />
        )}

        {/* Feature 1 : Aperçu live de la séance */}
        <div className="editor-card sidebar-panel">
          <button
            type="button"
            className="editor-toggle-btn"
            onClick={() => setShowPreview(v => !v)}
          >
            <span className="editor-section-title" style={{ margin: 0 }}>
              Aperçu de la séance
            </span>
            <span className="editor-toggle-chevron">{showPreview ? 'Masquer' : 'Afficher'}</span>
          </button>
          {!showPreview && <p>Votre résumé de travail, avec le statut et vos notes privées.</p>}

          {showPreview && (
            <div className="seance-preview">
              <div className="seance-preview__date">
                📅 {form.date
                  ? new Date(form.date + 'T00:00:00').toLocaleDateString('fr-FR', {
                      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
                    })
                  : '—'}
                {form.heureDebut && (
                  <span className="seance-preview__heure">
                    🕐 {form.heureDebut}{form.heureFin ? ` → ${form.heureFin}` : ''}
                  </span>
                )}
              </div>

              <h3 className="seance-preview__titre">
                {form.chapitre || <em style={{ color: '#9ca3af' }}>Titre de la séance…</em>}
              </h3>
              {/* ★ 13/12/2026 — activités complémentaires dans l'aperçu */}
              {activitesSec.some(a => a.titre.trim()) && (
                <ul className="entree-activites-secondaires">
                  {activitesSec.filter(a => a.titre.trim()).map((a, i) => <li key={i}>+ {a.titre}</li>)}
                </ul>
              )}

              <div className="seance-preview__badges">
                <span className="entree-type-badge" style={{ background: previewData.typeCfg.color }}>
                  {previewData.typeCfg.emoji} {previewData.typeCfg.label}
                </span>
                <span className="entree-statut-badge" style={{ background: previewData.statutCfg.bg, color: previewData.statutCfg.color }}>
                  {previewData.statutCfg.label}
                </span>
                {previewData.rubrique && (
                  <span
                    className="entree-card-rubrique-badge"
                    style={{
                      backgroundColor: (previewData.rubrique.couleur ?? '#64748b') + '1a',
                      borderColor: previewData.rubrique.couleur ?? '#64748b',
                      color: previewData.rubrique.couleur ?? '#64748b',
                    }}
                  >
                    {previewData.rubrique.nom}
                  </span>
                )}
                {form.isMarqueEvaluation && <span className="signet-badge">📌 Évaluation</span>}
              </div>

              {form.contenu && (
                <div className="seance-preview__contenu" dangerouslySetInnerHTML={{ __html: htmlRiche(form.contenu) }} />
              )}

              {form.objectifs && (
                <div className="seance-preview__objectifs">
                  🎯 <em>{form.objectifs}</em>
                </div>
              )}

              {form.competences.length > 0 && (
                <div className="seance-preview__competences">
                  {form.competences.map(c => (
                    <span key={c} className="competence-tag selected">{c}</span>
                  ))}
                </div>
              )}

              {piecesJointes.length > 0 && (
                <div className="seance-preview__pj">
                  📎 {piecesJointes.length} pièce{piecesJointes.length > 1 ? 's' : ''} jointe{piecesJointes.length > 1 ? 's' : ''}
                </div>
              )}

              {liens.length > 0 && (
                <div className="seance-preview__pj">
                  🌐 {liens.length} lien{liens.length > 1 ? 's' : ''} externe{liens.length > 1 ? 's' : ''}
                </div>
              )}

              {form.notesPrivees && (
                <div className="seance-preview__notes-privees">
                  🔒 <em>Notes privées : {form.notesPrivees}</em>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ══════════════════════════════════════════════════════
            Phase 34 — « Autres séances » organisées en vignettes
            (renommé en Phase 36 : antérieures + postérieures désormais)
            Navigation hiérarchique cliquable :
              1) Trimestres  →  2) Mois du trimestre  →  3) Semaines du mois
            Clic sur une vignette : ouvre le contenu complet dans une modale.
            Un fil d'Ariane en haut permet de remonter rapidement.
            Deux filtres transverses :
              • Direction (Antérieures / Postérieures / Toutes) — Feature 4
              • Titres réalisés uniquement                     — Feature 1 prof
            ═══════════════════════════════════════════════════════ */}
        <div className="editor-card sidebar-panel">
          <button
            type="button"
            className="editor-toggle-btn"
            onClick={() => setShowSeances(v => !v)}
          >
            <span className="editor-section-title" style={{ margin: 0 }}>
              Autres séances ({autresEntrees.length})
            </span>
            <span className="editor-toggle-chevron">{showSeances ? 'Masquer' : 'Parcourir'}</span>
          </button>
          <p>Classées par trimestre, mois et semaine.</p>

          {showSeances && (() => {
            // ── Feature 4 : filtrage par direction temporelle ──
            //   On construit un minuit (00:00) « aujourd'hui » comme pivot :
            //     - antérieures   = date strictement avant ce pivot
            //     - postérieures  = date >= pivot (aujourd'hui inclus)
            //     - toutes        = pas de filtrage temporel
            const aujourdhuiMinuit = (() => {
              const d = new Date();
              d.setHours(0, 0, 0, 0);
              return d;
            })();

            // ── Feature 1 (prof) : ensemble des noms de titres achevés ──
            //   Matching insensible à la casse/espaces, cohérent avec la
            //   logique côté élève (cf. ElveCahierPage.buildTitresAchevesSet).
            const titresAchevesNoms = new Set<string>();
            (cahier?.rubriques ?? []).forEach((r) => {
              (r.titres ?? []).forEach((t) => {
                if (t.statut === 'acheve' && t.nom) {
                  titresAchevesNoms.add(t.nom.trim().toLowerCase());
                }
              });
            });

            // ── Application des deux filtres en amont du regroupement ──
            const entreesFiltreesSidebar = autresEntrees.filter((e) => {
              const d = e.date?.toDate?.() ?? new Date(0);

              // Filtre Direction (Feature 4)
              if (directionSeances === 'anterieures' && d >= aujourdhuiMinuit) return false;
              if (directionSeances === 'posterieures' && d < aujourdhuiMinuit) return false;

              // Filtre Titres réalisés (Feature 1 prof)
              if (titresAchevesSeuls) {
                const chap = (e.chapitre ?? '').trim().toLowerCase();
                if (!chap || !titresAchevesNoms.has(chap)) return false;
              }

              return true;
            });

            // ── Regroupement hiérarchique des séances (sur la liste filtrée) ──
            //   Trimestres : Set d'identifiants distincts
            //   Pour chaque trimestre, on calcule mois et semaines à la volée.
            const trimestres = new Map<string, EntreeCahier[]>();
            entreesFiltreesSidebar.forEach(e => {
              const d = e.date?.toDate?.() ?? new Date(0);
              const key = getTrimestreKey(d);
              if (!trimestres.has(key)) trimestres.set(key, []);
              trimestres.get(key)!.push(e);
            });
            const trimestresOrdre = [...trimestres.keys()].sort((a, b) => b.localeCompare(a));

            // Disponibilité du filtre Titres : au moins un titre existant
            const aDesTitres = (cahier?.rubriques ?? []).some((r) => (r.titres?.length ?? 0) > 0);

            // Mois disponibles dans le trimestre sélectionné
            const moisDispos = (() => {
              if (!trimestreFiltre) return [];
              const map = new Map<string, EntreeCahier[]>();
              (trimestres.get(trimestreFiltre) ?? []).forEach(e => {
                const d = e.date?.toDate?.() ?? new Date(0);
                const k = getMoisKey(d);
                if (!map.has(k)) map.set(k, []);
                map.get(k)!.push(e);
              });
              return [...map.entries()].sort(([a], [b]) => b.localeCompare(a));
            })();

            // Semaines disponibles dans le mois sélectionné
            // (on utilise entreesFiltreesSidebar pour respecter les filtres Direction + Titres)
            const semainesDispos = (() => {
              if (!moisFiltre) return [];
              const map = new Map<string, EntreeCahier[]>();
              entreesFiltreesSidebar
                .filter(e => {
                  const d = e.date?.toDate?.() ?? new Date(0);
                  return getMoisKey(d) === moisFiltre;
                })
                .forEach(e => {
                  const d = e.date?.toDate?.() ?? new Date(0);
                  const k = getSemaineKey(d);
                  if (!map.has(k)) map.set(k, []);
                  map.get(k)!.push(e);
                });
              return [...map.entries()].sort(([a], [b]) => b.localeCompare(a));
            })();

            // Séances visibles (feuilles) selon le niveau atteint
            const seancesVisibles = (() => {
              if (semaineFiltre) {
                return entreesFiltreesSidebar.filter(e => {
                  const d = e.date?.toDate?.() ?? new Date(0);
                  return getSemaineKey(d) === semaineFiltre;
                });
              }
              return [];
            })();

            return (
              <div className="seances-timeline">

                {/* ══════════════════════════════════════════════════════
                    Barre de filtres transverses : Direction + Titres réalisés
                    Feature 4 : segmented control Antérieures / Postérieures / Toutes
                    Feature 1 (prof) : toggle « Titres réalisés uniquement »
                    Styles partagés avec .filtre-pill / .filtres-groupe
                    (définis dans ElveCahierFiltres.css, importé plus bas).
                    ═══════════════════════════════════════════════════════ */}
                <div className="seances-timeline__filtres" role="group" aria-label="Filtres des séances">
                  {/* Segmented control : direction temporelle */}
                  <div className="seances-timeline__segmented" role="tablist" aria-label="Direction temporelle">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={directionSeances === 'toutes'}
                      className={`seances-timeline__seg${directionSeances === 'toutes' ? ' seances-timeline__seg--actif' : ''}`}
                      onClick={() => {
                        setDirectionSeances('toutes');
                        // Réinitialise la navigation hiérarchique pour éviter un état vide/incohérent
                        setTrimestreFiltre(null); setMoisFiltre(null); setSemaineFiltre(null);
                      }}
                      title="Afficher toutes les séances (antérieures + postérieures)"
                    >
                      🗂️ Toutes
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={directionSeances === 'anterieures'}
                      className={`seances-timeline__seg${directionSeances === 'anterieures' ? ' seances-timeline__seg--actif' : ''}`}
                      onClick={() => {
                        setDirectionSeances('anterieures');
                        setTrimestreFiltre(null); setMoisFiltre(null); setSemaineFiltre(null);
                      }}
                      title="Séances déjà passées (date < aujourd'hui)"
                    >
                      ⏪ Antérieures
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={directionSeances === 'posterieures'}
                      className={`seances-timeline__seg${directionSeances === 'posterieures' ? ' seances-timeline__seg--actif' : ''}`}
                      onClick={() => {
                        setDirectionSeances('posterieures');
                        setTrimestreFiltre(null); setMoisFiltre(null); setSemaineFiltre(null);
                      }}
                      title="Séances planifiées à venir (date ≥ aujourd'hui)"
                    >
                      ⏩ Postérieures
                    </button>
                  </div>

                  {/* Toggle : Titres réalisés uniquement */}
                  {aDesTitres && (
                    <button
                      type="button"
                      className={`seances-timeline__toggle${titresAchevesSeuls ? ' seances-timeline__toggle--actif' : ''}`}
                      onClick={() => {
                        setTitresAchevesSeuls(v => !v);
                        setTrimestreFiltre(null); setMoisFiltre(null); setSemaineFiltre(null);
                      }}
                      aria-pressed={titresAchevesSeuls}
                      title="N'afficher que les séances dont le titre est marqué « Achevé »"
                    >
                      ✅ Titres réalisés uniquement
                    </button>
                  )}
                </div>

                {/* Fil d'Ariane des filtres — reset au clic */}
                <nav className="seances-timeline__breadcrumb" aria-label="Fil d'Ariane des périodes">
                  <button
                    type="button"
                    className="seances-timeline__crumb"
                    onClick={() => { setTrimestreFiltre(null); setMoisFiltre(null); setSemaineFiltre(null); }}
                  >
                    📅 Toutes les périodes
                  </button>
                  {trimestreFiltre && (
                    <>
                      <span className="seances-timeline__sep">›</span>
                      <button
                        type="button"
                        className="seances-timeline__crumb"
                        onClick={() => { setMoisFiltre(null); setSemaineFiltre(null); }}
                      >
                        {getTrimestreLabel(trimestreFiltre)}
                      </button>
                    </>
                  )}
                  {moisFiltre && (
                    <>
                      <span className="seances-timeline__sep">›</span>
                      <button
                        type="button"
                        className="seances-timeline__crumb"
                        onClick={() => setSemaineFiltre(null)}
                      >
                        {getMoisLabel(moisFiltre)}
                      </button>
                    </>
                  )}
                  {semaineFiltre && (
                    <>
                      <span className="seances-timeline__sep">›</span>
                      <span className="seances-timeline__crumb seances-timeline__crumb--actif">
                        {getSemaineLabel(semaineFiltre)}
                      </span>
                    </>
                  )}
                </nav>

                {/* Aucune séance brute */}
                {autresEntrees.length === 0 && (
                  <p style={{ textAlign: 'center', color: '#9ca3af', padding: '1rem 0' }}>
                    Aucune séance enregistrée.
                  </p>
                )}

                {/* Les filtres ont tout masqué : message dédié */}
                {autresEntrees.length > 0 && entreesFiltreesSidebar.length === 0 && (
                  <p style={{ textAlign: 'center', color: '#9ca3af', padding: '1rem 0' }}>
                    🔍 Aucune séance ne correspond aux filtres actifs.
                  </p>
                )}

                {/* Niveau 1 : Trimestres */}
                {entreesFiltreesSidebar.length > 0 && !trimestreFiltre && (
                  <div className="seances-timeline__grille">
                    {trimestresOrdre.map(key => {
                      const nb = trimestres.get(key)!.length;
                      return (
                        <button
                          key={key}
                          type="button"
                          className="seances-timeline__vignette seances-timeline__vignette--trimestre"
                          onClick={() => setTrimestreFiltre(key)}
                        >
                          <span className="seances-timeline__vignette-icon">📅</span>
                          <span className="seances-timeline__vignette-label">{getTrimestreLabel(key)}</span>
                          <span className="seances-timeline__vignette-count">{nb} séance{nb > 1 ? 's' : ''}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Niveau 2 : Mois du trimestre */}
                {trimestreFiltre && !moisFiltre && (
                  <div className="seances-timeline__grille">
                    {moisDispos.map(([key, list]) => (
                      <button
                        key={key}
                        type="button"
                        className="seances-timeline__vignette seances-timeline__vignette--mois"
                        onClick={() => setMoisFiltre(key)}
                      >
                        <span className="seances-timeline__vignette-icon">🗓️</span>
                        <span className="seances-timeline__vignette-label">{getMoisLabel(key)}</span>
                        <span className="seances-timeline__vignette-count">{list.length} séance{list.length > 1 ? 's' : ''}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Niveau 3 : Semaines du mois */}
                {moisFiltre && !semaineFiltre && (
                  <div className="seances-timeline__grille">
                    {semainesDispos.map(([key, list]) => (
                      <button
                        key={key}
                        type="button"
                        className="seances-timeline__vignette seances-timeline__vignette--semaine"
                        onClick={() => setSemaineFiltre(key)}
                      >
                        <span className="seances-timeline__vignette-icon">📆</span>
                        <span className="seances-timeline__vignette-label">{getSemaineLabel(key)}</span>
                        <span className="seances-timeline__vignette-count">{list.length} séance{list.length > 1 ? 's' : ''}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Niveau 4 (feuilles) : vignettes de séances cliquables → modale */}
                {semaineFiltre && (
                  <div className="seances-timeline__grille seances-timeline__grille--seances">
                    {seancesVisibles.map(e => {
                      const isCurrentEntry = e.id === entreeId;
                      const typeCfg = typesSeance.info(e.typeContenu, e.typeInfo); // Phase 66
                      const statutCfg = STATUT_CONFIG[e.statut];
                      const dateSeance = e.date?.toDate?.() ?? new Date(0);
                      // Feature 4 — badge visuel Passée/À venir
                      //   Comparaison contre minuit « aujourd'hui » local ;
                      //   permet à l'enseignant d'identifier en un coup d'œil.
                      const estPassee = dateSeance < aujourdhuiMinuit;
                      return (
                        <button
                          key={e.id}
                          type="button"
                          className={`seances-timeline__carte${isCurrentEntry ? ' seances-timeline__carte--actuelle' : ''}`}
                          style={{ borderLeftColor: typeCfg.color }}
                          onClick={() => setSeanceModaleId(e.id)}
                          title="Cliquer pour afficher le contenu complet"
                        >
                          <span className="seances-timeline__carte-date">
                            {dateSeance.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                          </span>
                          <span className="seances-timeline__carte-titre">{e.chapitre}</span>
                          <span className="seances-timeline__carte-badges">
                            <span className="entree-type-badge" style={{ background: typeCfg.color }}>
                              {typeCfg.emoji} {typeCfg.label}
                            </span>
                            <span className="entree-statut-badge" style={{ background: statutCfg.bg, color: statutCfg.color }}>
                              {statutCfg.label}
                            </span>
                            {/* Badge temporel : passée (gris) ou à venir (bleu) */}
                            <span
                              className={`seances-timeline__carte-temps seances-timeline__carte-temps--${estPassee ? 'passee' : 'a-venir'}`}
                              aria-label={estPassee ? 'Séance passée' : 'Séance à venir'}
                            >
                              {estPassee ? '⏪ Passée' : '⏩ À venir'}
                            </span>
                            {isCurrentEntry && (
                              <span className="seances-timeline__carte-en-cours">✎ en cours</span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

              </div>
            );
          })()}
        </div>

        {/* ══════════════════════════════════════════════════════
            Modale de prévisualisation plein écran d'une séance
            Ouverte via setSeanceModaleId(id) depuis la timeline.
            ═══════════════════════════════════════════════════════ */}
        {seanceModaleId && (() => {
          const seance = autresEntrees.find(e => e.id === seanceModaleId);
          if (!seance) return null;
          const typeCfg = typesSeance.info(seance.typeContenu, seance.typeInfo); // Phase 66
          const statutCfg = STATUT_CONFIG[seance.statut];
          const dateSeance = seance.date?.toDate?.() ?? new Date(0);
          return (
            <div
              className="seance-preview-modale-overlay"
              onClick={() => setSeanceModaleId(null)}
              role="presentation"
            >
              <div
                className="seance-preview-modale"
                role="dialog"
                aria-modal="true"
                aria-label="Aperçu d'une séance"
                onClick={e => e.stopPropagation()}
              >
                <header className="seance-preview-modale__header" style={{ borderLeftColor: typeCfg.color }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="seance-preview-modale__date">
                      📅 {dateSeance.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                      {seance.heureDebut && (
                        <span style={{ marginLeft: 8 }}>🕐 {seance.heureDebut}{seance.heureFin ? ` → ${seance.heureFin}` : ''}</span>
                      )}
                    </div>
                    <h3 className="seance-preview-modale__titre">{seance.chapitre}</h3>
                    <div className="seance-preview-modale__badges">
                      <span className="entree-type-badge" style={{ background: typeCfg.color }}>
                        {typeCfg.emoji} {typeCfg.label}
                      </span>
                      <span className="entree-statut-badge" style={{ background: statutCfg.bg, color: statutCfg.color }}>
                        {statutCfg.label}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="seance-preview-modale__fermer"
                    onClick={() => setSeanceModaleId(null)}
                    aria-label="Fermer l'aperçu"
                  >✕</button>
                </header>

                <div className="seance-preview-modale__corps">
                  {seance.objectifs && (
                    <div className="seance-preview-modale__objectifs">
                      🎯 <em>{seance.objectifs}</em>
                    </div>
                  )}

                  {seance.contenu && (
                    <section>
                      <h4 className="seance-preview-modale__section">📘 Contenu de la leçon</h4>
                      <div className="rte-content rte-content--lecture" dangerouslySetInnerHTML={{ __html: htmlRiche(seance.contenu) }} />
                    </section>
                  )}

                  {seance.exerciceJour && (
                    <section>
                      <h4 className="seance-preview-modale__section">🎯 Exercice du jour</h4>
                      <div className="rte-content rte-content--lecture" dangerouslySetInnerHTML={{ __html: htmlRiche(seance.exerciceJour) }} />
                    </section>
                  )}

                  {seance.exerciceDomicile && (
                    <section>
                      <h4 className="seance-preview-modale__section">🏠 Exercice à domicile</h4>
                      <div className="rte-content rte-content--lecture" dangerouslySetInnerHTML={{ __html: htmlRiche(seance.exerciceDomicile) }} />
                    </section>
                  )}

                  {seance.competences && seance.competences.length > 0 && (
                    <section>
                      <h4 className="seance-preview-modale__section">🎓 Compétences visées</h4>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {seance.competences.map(c => (
                          <span key={c} className="competence-tag selected">{c}</span>
                        ))}
                      </div>
                    </section>
                  )}
                </div>

                <footer className="seance-preview-modale__footer">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setSeanceModaleId(null)}
                  >
                    Fermer
                  </button>
                  {seance.id !== entreeId && (
                    <button
                      type="button"
                      className="btn-pedaclic"
                      onClick={() => {
                        setSeanceModaleId(null);
                        navigate(`/prof/cahiers/${cahierId}/modifier/${seance.id}`);
                      }}
                    >
                      ✏️ Ouvrir cette séance
                    </button>
                  )}
                </footer>
              </div>
            </div>
          );
        })()}
      </aside>
      </div>
    </div>
  );
};

export default EntreeEditorPage;
