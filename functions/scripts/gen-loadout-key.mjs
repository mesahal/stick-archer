// Prints a fresh loadout key pair for production: the private JWK goes into the Functions secret
// (firebase functions:secrets:set LOADOUT_PRIVATE_JWK), the public one into VITE_LOADOUT_PUBLIC_JWK.
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
console.log('LOADOUT_PRIVATE_JWK=' + JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)));
console.log('VITE_LOADOUT_PUBLIC_JWK=' + JSON.stringify(await crypto.subtle.exportKey('jwk', pair.publicKey)));
