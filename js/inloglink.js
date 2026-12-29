// Haalt de eenmalige sleutel uit een gekopieerde inloglink van Supabase, zonder de link te openen.
const SOORTEN = ['magiclink', 'email', 'signup', 'invite', 'recovery'];
/** Geeft { type, token_hash }, of null als het geen inloglink van dit project is. */
export function leesInloglink(tekst, basis) {
  let url;
  try { url = new URL(String(tekst).trim().replace(/^<|>$/g, '')); } catch (e) { return null; }
  // Sommige mailprogramma's verpakken een link in hun eigen adres.
  for (let i = 0; i < 3 && url.origin !== basis; i++) {
    const binnen = url.searchParams.get('url') || url.searchParams.get('q');
    try { url = new URL(binnen); } catch (e) { return null; }
  }
  const sleutel = url.searchParams.get('token') || url.searchParams.get('token_hash'), type = url.searchParams.get('type');
  return url.origin === basis && url.pathname === '/auth/v1/verify' && sleutel && SOORTEN.includes(type) ? { type, token_hash: sleutel } : null;
}
