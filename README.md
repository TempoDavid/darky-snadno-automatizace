# Odpovědi na „DÁREK“ pod Facebookem Dárky Snadno

Každých ~10–15 minut projde GitHub Actions posledních 40 příspěvků a reelů na Facebooku.
Pod komentáře se slovem DÁREK (i „darek“, „dárky“, „dareček“ nebo samotné 🎁),
na které stránka ještě neodpověděla, napíše veřejně:

> Děkujeme za zájem. Odkaz na kvíz je www.darkysnadno.cz 🎁

- Jen Facebook. Instagram řeší ManyChat.
- Komentáře starší než 21 dní nechává být, na jeden běh max. 40 odpovědí.
- Komentáře bez slova DÁREK (třeba „Hlavně Kája“) přeskočí, ty je potřeba vyřídit ručně.

## Proč ne automatizace v Business Suite
Meta ji u evropských stránek kvůli pravidlům o soukromí neukazuje / nespouští.
Veřejná odpověď přes Graph API pod tato omezení nespadá.

## Token
Secret `META_TOKEN` v repozitáři. Potřebuje oprávnění `pages_manage_engagement`,
`pages_read_engagement`, `pages_read_user_content`, `pages_show_list`.
Dlouhodobý uživatelský token z aplikace „Darky Snadno Panel“ — skript si z něj vezme token stránky.
Přístup k datům vyprší zhruba po 90 dnech, pak je potřeba token obnovit stejně jako u panelu.

## Ruční spuštění / test
- GitHub → Actions → „Odpovědi na DÁREK“ → Run workflow (zaškrtni „nanečisto“ pro test).
- Lokálně: `node odpovez.mjs --env ../panel/.env.local --dry`
