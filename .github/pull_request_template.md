## Summary

<!-- Briefly describe what changed and why. -->

## Verification

- [ ] `npm run test:cleaner && npm run test:fragments && npm run test:cws && npm run test:pkg`
- [ ] `npx ts-node scripts/validate-ota.ts && npm run lint`
- [ ] `npm run build:chrome && npm run verify:chrome`
- [ ] Verified English (`en`), Traditional Chinese (`zh_TW`, `zh_HK`), and Japanese (`ja`) key parity and zero CJK/Kana outside supported locale catalogs
- [ ] Confirmed contributions are licensed under GPL-3.0
