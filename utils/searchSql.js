// Search ma "Khushi" ane "khushi" sarkha ganva: u.name COLLATE ${ANY_CASE} LIKE ?
// XAMPP ma aa pote thay che, pan TiDB (live) ma nana / mota akshar alag ganay che, etle spasht kahevu pade.
const ANY_CASE = 'utf8mb4_general_ci';

module.exports = { ANY_CASE };
