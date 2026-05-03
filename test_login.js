async function testLogin(email, password) {
  try {
    const response = await fetch('http://localhost:3001/api/auth/email-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await response.json();
    if (response.ok) {
      console.log('✅ Login SUCCESS! Role:', data.user.role, '| Email:', data.user.email);
    } else {
      console.error('❌ Login FAILED:', response.status, JSON.stringify(data));
    }
  } catch (error) {
    console.error('🔴 Network error:', error.message);
  }
}

testLogin('rcinsoma.chmsu@gmail.com', 'Admin123!');
