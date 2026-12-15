/**
 * VÉRIFICATION DE LA LECTURE DES AVIS — outil de diagnostic, en lecture seule.
 *
 *     npm run verifier-avis
 *
 * Affiche ce que la clé publique voit réellement dans la base : le nombre
 * d'avis, l'ordre, et les valeurs BRUTES des champs (niveaux, lien de
 * l'auteur…). C'est ce qui permet de vérifier que le portfolio et aeeureka
 * disent exactement la même chose. Le portfolio n'affiche que les avis du
 * tutorat (`activite`) ; ce script les montre tous, avec leur offre.
 *
 * Ce script refait la requête à la main plutôt que d'importer src/lib/avis.ts :
 * il doit pouvoir tourner seul, sans passer par Astro.
 *
 * ⚠️ Il n'écrit rien et ne peut rien écrire : la clé « anon » n'a que le droit
 *    de lire les avis approuvés.
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const cle = process.env.SUPABASE_ANON_KEY;

if (!url || !cle) {
  console.error(
    "\nSUPABASE_URL et/ou SUPABASE_ANON_KEY sont absents.\n" +
      "Crée un fichier .env à la racine du projet à partir de .env.example,\n" +
      "puis relance : npm run verifier-avis\n"
  );
  process.exit(1);
}

const COLONNES = [
  'id',
  'type',
  'activite',
  'auteur_prenom',
  'auteur_nom_public',
  'auteur_lien',
  'auteur_lien_autre',
  'afficher_nom_complet',
  'niveaux',
  'niveau_detail',
  'annee_debut',
  'annee_fin',
  'commentaire',
  'texte_complet',
  'mention',
  'date_approbation',
  'date_rejet',
].join(', ');

const SELECT = `${COLONNES}, avis_matieres ( avis_id, matiere_id, cours_id )`;

const sb = createClient(url, cle, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// La même lecture que `getAvis` (src/lib/avis.ts), dans le même ordre.
const lecture = await sb
  .from('avis')
  .select(SELECT)
  .order('date_approbation', { ascending: false })
  .order('auteur_nom_public', { ascending: true })
  .order('id', { ascending: true });

// PROVISOIRE, comme là-bas : la base donnera bientôt le nom déjà mis en forme
// (`auteur_nom_public`). Tant qu'elle n'a pas cette colonne (code 42703), on lit
// comme avant. À retirer en même temps que dans src/lib/avis.ts.
const commeAvant = lecture.error?.code === '42703';
const selectAvant = SELECT
  .replace('auteur_nom_public', 'auteur_nom')
  .replace('date_approbation', 'created_at, date_approbation');

const { data, error } = commeAvant
  ? await sb
      .from('avis')
      .select(selectAvant)
      .order('created_at', { ascending: false })
      .order('auteur_nom', { ascending: true })
  : lecture;

if (error) {
  console.error('\nLecture impossible :', error.message, '\n');
  process.exit(1);
}

const duTutorat = data.filter((a) => a.activite === 'tutorat').length;
console.log(`\n${data.length} avis lisibles par la clé publique, dont ${duTutorat} du tutorat (les seuls que le portfolio affiche).`);
console.log(
  commeAvant
    ? "Lecture d'avant : la base n'a pas encore la colonne auteur_nom_public.\n"
    : 'Nom déjà mis en forme par la base (auteur_nom_public).\n'
);

for (const [i, a] of data.entries()) {
  const abrege = (a.commentaire ?? '').replace(/\s+/g, ' ').slice(0, 70);
  console.log(`--- ${i + 1} ------------------------------------------------`);
  console.log('  type                 :', a.type);
  console.log('  activite             :', a.activite);
  console.log('  prénom / nom         :', a.auteur_prenom, '/', commeAvant ? a.auteur_nom : a.auteur_nom_public);
  console.log('  afficher_nom_complet :', a.afficher_nom_complet);
  console.log('  auteur_lien          :', a.auteur_lien, '| autre :', a.auteur_lien_autre);
  console.log('  niveaux (brut)       :', JSON.stringify(a.niveaux));
  console.log('  niveau_detail        :', a.niveau_detail);
  console.log('  années               :', a.annee_debut, '→', a.annee_fin);
  console.log('  matières / cours     :', JSON.stringify(a.avis_matieres));
  console.log('  commentaire          :', abrege + (abrege.length === 70 ? '…' : ''));
  console.log('  texte_complet        :', Array.isArray(a.texte_complet)
    ? `${a.texte_complet.length} paragraphe(s)`
    : typeof a.texte_complet);
  console.log('  mention              :', a.mention);
  console.log('  date_approbation     :', a.date_approbation);
  if (commeAvant) console.log('  created_at           :', a.created_at);
}

// Noms des matières et des cours : deux requêtes séparées, parce que le lien
// entre `avis_matieres` et `cours` est une clé composite (cours_id, matiere_id)
// que PostgREST ne sait pas suivre.
const liens = data.flatMap((a) => a.avis_matieres ?? []);
const idsMatieres = [...new Set(liens.map((l) => l.matiere_id).filter((v) => v != null))];
const idsCours = [...new Set(liens.map((l) => l.cours_id).filter((v) => v != null))];

if (idsMatieres.length) {
  const { data: m, error: e } = await sb.from('matieres').select('id, nom').in('id', idsMatieres);
  console.log('\nmatieres :', e ? `ERREUR — ${e.message}` : JSON.stringify(m));
}
if (idsCours.length) {
  const { data: c, error: e } = await sb
    .from('cours')
    .select('id, matiere_id, nom')
    .in('id', idsCours);
  console.log('cours    :', e ? `ERREUR — ${e.message}` : JSON.stringify(c));
}

console.log('');
