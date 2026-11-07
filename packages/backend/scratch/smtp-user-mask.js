const u=String(process.env.SMTP_USER||'').trim();
const at=u.indexOf('@');
const masked=at>2?u.slice(0,2)+'***'+u.slice(at):'(missing)';
console.log(masked);
