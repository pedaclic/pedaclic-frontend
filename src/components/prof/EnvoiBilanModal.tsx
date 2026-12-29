/**
 * ============================================================
 * COMPOSANT : EnvoiBilanModal (Phase 78)
 * ============================================================
 * Envoi du bilan à la famille par la messagerie de l'APPAREIL :
 *   1. « Ouvrir ma messagerie » : message déjà rédigé (lien mailto:).
 *      Un tel lien ne peut pas porter de pièce jointe.
 *   2. « Partager la fiche PDF » : menu de partage de l'appareil (Mail,
 *      WhatsApp…), fiche jointe. Absent si le navigateur ne le permet
 *      pas : la fiche se télécharge alors, à joindre soi-même.
 *
 * PedaClic n'envoie rien lui-même et n'enregistre pas l'adresse.
 * Styles : src/styles/BilanFamille.css (« bf-envoi »)
 * ============================================================
 */

import React, { useEffect, useRef, useState } from 'react';
import { Copy, FileDown, Mail, Share2, X } from 'lucide-react';
import { lienMail } from '../../utils/bilanFamille';
import type { jsPDF } from 'jspdf';

interface EnvoiBilanModalProps {
  nom: string;
  message: { objet: string; corps: string };
  adresse: string;
  onAdresse: (adresse: string) => void;
  creerPdf: () => Promise<{ doc: jsPDF; nomFichier: string }>;
  onFermer: () => void;
}

const EnvoiBilanModal: React.FC<EnvoiBilanModalProps> = ({ nom, message, adresse, onAdresse, creerPdf, onFermer }) => {
  const dialogue = useRef<HTMLDialogElement>(null);
  const champAdresse = useRef<HTMLInputElement>(null);
  const [objet, setObjet] = useState(message.objet);
  const [corps, setCorps] = useState(message.corps);
  // Préparé dès l'ouverture : le partage doit partir au moment du clic,
  // sinon Safari le refuse.
  const [pdf, setPdf] = useState<{ doc: jsPDF; fichier: File } | null>(null);
  // Affiché dans la fenêtre : une notification resterait cachée derrière elle
  const [avis, setAvis] = useState('');
  const [pdfEnEchec, setPdfEnEchec] = useState(false);

  useEffect(() => {
    if (!dialogue.current?.open) dialogue.current?.showModal(); // touche Échap et focus gérés par le navigateur
    let ferme = false;
    creerPdf()
      .then(({ doc, nomFichier }) => {
        if (!ferme) setPdf({ doc, fichier: new File([doc.output('blob')], nomFichier, { type: 'application/pdf' }) });
      })
      .catch((err) => {
        console.error('[EnvoiBilanModal] PDF :', err);
        if (!ferme) setPdfEnEchec(true);
      });
    return () => { ferme = true; };
  }, []); // le contenu ne change pas tant que la fenêtre est ouverte

  const partageable = !!pdf && !!navigator.canShare?.({ files: [pdf.fichier] });

  /** Adresse vide acceptée (à compléter dans la messagerie), adresse mal écrite refusée */
  const ouvrirMessagerie = (e: React.MouseEvent) => {
    if (!champAdresse.current?.reportValidity()) e.preventDefault();
  };
  const partager = async () => {
    if (!pdf) return;
    try {
      await navigator.share({ files: [pdf.fichier], title: objet, text: corps });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return; // partage annulé
      console.error('[EnvoiBilanModal] partage :', err);
      setAvis('Le partage n’a pas abouti. Téléchargez la fiche PDF, puis joignez-la à votre message.');
    }
  };
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(`${objet}\n\n${corps}`);
      setAvis('Message copié.');
    } catch {
      setAvis('La copie n’a pas abouti. Sélectionnez le texte, puis copiez-le.');
    }
  };

  return (
    <dialog ref={dialogue} className="bf-envoi" aria-labelledby="bf-envoi-titre" onClose={onFermer}>
      <header>
        <h3 id="bf-envoi-titre">Écrire à la famille de {nom}</h3>
        <button type="button" className="bf-fleche" aria-label="Fermer" onClick={() => dialogue.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <label htmlFor="bf-adresse">Adresse e-mail du parent</label>
      <input id="bf-adresse" ref={champAdresse} type="email" className="prof-input" autoComplete="off"
        value={adresse} onChange={(e) => onAdresse(e.target.value)} />

      <label htmlFor="bf-objet">Objet</label>
      <input id="bf-objet" type="text" className="prof-input" value={objet} onChange={(e) => setObjet(e.target.value)} />

      <label htmlFor="bf-corps">Message</label>
      <textarea id="bf-corps" className="prof-textarea" rows={12} value={corps} onChange={(e) => setCorps(e.target.value)} />

      <div className="bf-envoi-actions">
        <a className="prof-btn prof-btn-primary" href={lienMail(adresse, objet, corps)} onClick={ouvrirMessagerie}>
          <Mail size={18} aria-hidden="true" /> Ouvrir ma messagerie
        </a>
        {partageable ? (
          <button type="button" className="prof-btn prof-btn-secondary" onClick={partager}>
            <Share2 size={18} aria-hidden="true" /> Partager la fiche PDF
          </button>
        ) : (
          <button type="button" className="prof-btn prof-btn-secondary" disabled={!pdf} onClick={() => pdf?.doc.save(pdf.fichier.name)}>
            <FileDown size={18} aria-hidden="true" /> {pdf || pdfEnEchec ? 'Télécharger la fiche PDF' : 'Création du PDF…'}
          </button>
        )}
        <button type="button" className="prof-btn prof-btn-secondary" onClick={copier}>
          <Copy size={18} aria-hidden="true" /> Copier
        </button>
      </div>
      <p className="bf-avis" role="status">{avis}</p>
      <p className="bf-precision">
        {pdfEnEchec
          ? 'La fiche PDF n’a pas pu être créée. Le message peut tout de même être envoyé.'
          : partageable
            ? '« Ouvrir ma messagerie » envoie le texte seul. Pour joindre la fiche, choisissez « Partager la fiche PDF », puis Mail : l’adresse sera à saisir.'
            : '« Ouvrir ma messagerie » envoie le texte seul. Pour joindre la fiche, téléchargez-la, puis ajoutez-la à votre message.'}
      </p>
    </dialog>
  );
};

export default EnvoiBilanModal;
