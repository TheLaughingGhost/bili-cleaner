## Summary

<!-- Briefly describe what changed and why. -->

## Verification

- [ ] `npm run test:cleaner && npm run test:fragments && npm run test:cws && npm run test:pkg`
- [ ] `npx ts-node scripts/validate-ota.ts && npm run lint`
- [ ] `npm run build:chrome && npm run verify:chrome`
- [ ] Verified English + Traditional Chinese (`zh_TW`) key parity and zero CJK outside `public/_locales/zh_TW/messages.json`
- [ ] Confirmed contributions are licensed under GPL-3.0
