const n=require('nodemailer');
const u=String(process.env.SMTP_USER||'').trim();
const p=String(process.env.SMTP_PASS||process.env.SMTP_PASSWORD||'').trim();
console.log(JSON.stringify({user_set:!!u,pass_set:!!p,pass_len:p.length,host:process.env.SMTP_HOST||'smtp.gmail.com',from:process.env.EMAIL_FROM||'',frontend:process.env.FRONTEND_URL||null}));
if(!u||!p){console.log('VERIFY_FAIL missing');process.exit(1)}
const t=n.createTransport({host:process.env.SMTP_HOST||'smtp.gmail.com',port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',family:4,auth:{user:u,pass:p}});
t.verify().then(function(){console.log('VERIFY_OK');process.exit(0)}).catch(function(e){console.log('VERIFY_FAIL',e&&(e.response||e.message)||e);process.exit(1)});
