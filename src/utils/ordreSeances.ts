// ============================================================
// PedaClic — Ordre chronologique des séances du cahier de textes
// ★ 13/12/2026 — Cohérence chronologique d'une journée
//
// Constat : le champ `date` d'une séance est enregistré à minuit
// (sans l'heure). Trier sur `date` seule laissait donc les séances
// d'un même jour dans l'ordre de SAISIE (champ `ordre = Date.now()`),
// si bien qu'une séance de 17:00 saisie avant celle de 16:45
// s'affichait avant elle.
//
// Ce module est 100 % côté affichage : il ne lit ni n'écrit rien
// dans Firestore, et ne change aucune donnée existante.
// ============================================================

/** Forme minimale d'une séance utile au tri (compatible EntreeCahier). */
export interface SeanceTriable {
  id?: string;
  /** Timestamp Firestore, Date, chaîne ISO ou millisecondes */
  date?: unknown;
  heureDebut?: string;
  heureFin?: string;
  ordre?: number;
  statut?: string;
}

/** Convertit la date d'une séance (Timestamp, Date, string, number) en millisecondes. */
export function dateSeanceMs(date: unknown): number {
  if (!date) return 0;
  const d = date as { toMillis?: () => number; toDate?: () => Date };
  if (typeof d.toMillis === 'function') return d.toMillis();
  if (typeof d.toDate === 'function') return d.toDate().getTime();
  if (date instanceof Date) return date.getTime();
  if (typeof date === 'number') return date;
  if (typeof date === 'string') {
    const t = new Date(date).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}

/** Clé « AAAA-MM-JJ » (heure locale) de la date d'une séance. */
export function cleJourSeance(date: unknown): string {
  const d = new Date(dateSeanceMs(date));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Heure "HH:mm" → minutes depuis minuit.
 * Une heure absente ou illisible renvoie +Infinity : la séance sans
 * heure est placée en FIN de journée.
 */
export function heureEnMinutes(heure?: string): number {
  if (!heure) return Number.POSITIVE_INFINITY;
  const m = /^(\d{1,2}):(\d{2})/.exec(heure.trim());
  if (!m) return Number.POSITIVE_INFINITY;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Compare deux séances DU MÊME JOUR : heure de début, puis ordre de saisie. */
function comparerDansLaJournee(a: SeanceTriable, b: SeanceTriable): number {
  const ha = heureEnMinutes(a.heureDebut);
  const hb = heureEnMinutes(b.heureDebut);
  if (ha !== hb) return ha < hb ? -1 : 1;
  return (a.ordre ?? 0) - (b.ordre ?? 0);
}

/**
 * Tri chronologique complet (du plus ancien au plus récent) :
 * jour → heure de début → ordre de saisie.
 */
export function comparerSeancesChrono(a: SeanceTriable, b: SeanceTriable): number {
  const ja = cleJourSeance(a.date);
  const jb = cleJourSeance(b.date);
  if (ja !== jb) return ja < jb ? -1 : 1;
  return comparerDansLaJournee(a, b);
}

/**
 * Tri d'affichage : les JOURS suivent le sens choisi (« Plus récent » /
 * « Plus ancien »), mais à l'intérieur d'une journée les séances vont
 * TOUJOURS de la première à la dernière heure.
 */
export function comparerSeancesAffichage(
  a: SeanceTriable,
  b: SeanceTriable,
  sens: 'asc' | 'desc' = 'asc',
): number {
  const ja = cleJourSeance(a.date);
  const jb = cleJourSeance(b.date);
  if (ja !== jb) {
    const diff = ja < jb ? -1 : 1;
    return sens === 'asc' ? diff : -diff;
  }
  return comparerDansLaJournee(a, b);
}

/**
 * Rang chronologique (1, 2, 3…) de chaque séance de la liste :
 * sert au numéro affiché dans la pastille de la carte.
 */
export function rangsChronologiques<T extends SeanceTriable & { id: string }>(liste: T[]): Map<string, number> {
  const rangs = new Map<string, number>();
  [...liste].sort(comparerSeancesChrono).forEach((s, i) => rangs.set(s.id, i + 1));
  return rangs;
}

/**
 * Détecte les séances d'un même jour dont les horaires se chevauchent.
 * - Les séances annulées ou reportées ne comptent pas.
 * - Une séance sans heure de début est ignorée.
 * - Sans heure de fin, la séance est considérée comme ponctuelle (début = fin).
 * Retourne, pour chaque séance concernée, l'id des séances qu'elle chevauche.
 */
export function detecterChevauchements<T extends SeanceTriable & { id: string }>(liste: T[]): Map<string, string[]> {
  const resultat = new Map<string, string[]>();
  const parJour = new Map<string, T[]>();

  liste.forEach((s) => {
    if (s.statut === 'annule' || s.statut === 'reporte') return;
    if (!Number.isFinite(heureEnMinutes(s.heureDebut))) return;
    const cle = cleJourSeance(s.date);
    if (!parJour.has(cle)) parJour.set(cle, []);
    parJour.get(cle)!.push(s);
  });

  parJour.forEach((seances) => {
    for (let i = 0; i < seances.length; i++) {
      for (let j = i + 1; j < seances.length; j++) {
        if (seChevauchent(seances[i], seances[j])) {
          ajouter(resultat, seances[i].id, seances[j].id);
          ajouter(resultat, seances[j].id, seances[i].id);
        }
      }
    }
  });
  return resultat;
}

/** Vrai si deux créneaux [début, fin[ d'un même jour se recouvrent. */
export function seChevauchent(a: SeanceTriable, b: SeanceTriable): boolean {
  const da = heureEnMinutes(a.heureDebut);
  const db = heureEnMinutes(b.heureDebut);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return false;
  const fa = Math.max(da, Number.isFinite(heureEnMinutes(a.heureFin)) ? heureEnMinutes(a.heureFin) : da);
  const fb = Math.max(db, Number.isFinite(heureEnMinutes(b.heureFin)) ? heureEnMinutes(b.heureFin) : db);
  // Deux séances ponctuelles à la même heure se chevauchent ; sinon intervalle semi-ouvert
  if (da === fa && db === fb) return da === db;
  return da < fb && db < fa;
}

function ajouter(map: Map<string, string[]>, cle: string, valeur: string) {
  const l = map.get(cle) ?? [];
  if (!l.includes(valeur)) l.push(valeur);
  map.set(cle, l);
}
