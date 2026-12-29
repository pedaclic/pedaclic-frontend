/**
 * ============================================================
 * RetourEspace — bouton « ← Retour au tableau de bord » (Phase 77)
 * ============================================================
 * À placer en tête des pages ouvertes depuis un tableau de bord.
 * La destination dépend du compte connecté ; rien n'est affiché
 * pour un visiteur. C'est un vrai lien : clavier, nouvel onglet
 * et lecteurs d'écran fonctionnent sans code supplémentaire.
 * ============================================================
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import '../../styles/RetourEspace.css';

/** Espace d'accueil de chaque type de compte */
const ESPACES: Record<string, { chemin: string; libelle: string }> = {
  prof:   { chemin: '/prof/dashboard',   libelle: 'Retour au tableau de bord' },
  eleve:  { chemin: '/eleve/dashboard',  libelle: 'Retour au tableau de bord' },
  parent: { chemin: '/parent/dashboard', libelle: 'Retour au tableau de bord' },
  admin:  { chemin: '/admin',            libelle: "Retour à l'administration" },
};

interface RetourEspaceProps {
  /** Page sans marges propres : ajoute celles du contenu */
  avecMarges?: boolean;
}

const RetourEspace: React.FC<RetourEspaceProps> = ({ avecMarges = false }) => {
  const { currentUser } = useAuth();
  const espace = currentUser?.role ? ESPACES[currentUser.role] : undefined;
  if (!espace) return null;

  return (
    <div className={`retour-espace ${avecMarges ? 'retour-espace--marges' : ''}`}>
      <Link to={espace.chemin} className="retour-espace__lien">
        <ArrowLeft size={18} aria-hidden="true" /> {espace.libelle}
      </Link>
    </div>
  );
};

export default RetourEspace;
