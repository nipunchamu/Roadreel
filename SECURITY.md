# Security notes

- `config.js` is delivered to every visitor. Only place a Supabase Project URL and public publishable/anon key there.
- Never place Supabase secret/service-role keys, database passwords, private tokens, or personal data in this repository or frontend files.
- The Supabase SQL enables anonymous inserts for a basic, approximate video counter. This is not a verified analytics system and can be abused; do not use it to store sensitive information.
- Do not commit Google Maps Timeline exports or generated personal travel videos.
- If a credential is exposed, revoke or rotate it immediately. Deleting it in a later commit does not remove it from Git history.
