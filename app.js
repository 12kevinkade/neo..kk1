const API_URL = ''; // Same origin
let token = localStorage.getItem('neo_token');

// Auth Toggle
function toggleAuth(isSignup) {
    document.getElementById('login-panel').classList.toggle('hidden', isSignup);
    document.getElementById('signup-panel').classList.toggle('hidden', !isSignup);
}

// Initial session check
if (token) {
    showDashboard();
}

async function login() {
    const identifier = document.getElementById('login-identifier').value;
    const password = document.getElementById('login-password').value;

    try {
        const response = await fetch(`${API_URL}/api/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier, password })
        });

        const data = await response.json();
        if (response.ok) {
            token = data.token;
            localStorage.setItem('neo_token', token);
            showDashboard();
        } else {
            alert(data.error);
        }
    } catch (err) {
        console.error(err);
        alert('Login failed. Is server running?');
    }
}

async function signup() {
    const name = document.getElementById('signup-name').value;
    const email = document.getElementById('signup-email').value;
    const accountNumber = document.getElementById('signup-account').value;
    const cardNumber = document.getElementById('signup-card').value;
    const pin = document.getElementById('signup-pin').value;
    const password = document.getElementById('signup-password').value;

    try {
        const response = await fetch(`${API_URL}/api/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, accountNumber, cardNumber, pin, password })
        });

        if (response.ok) {
            alert('Signup successful! Please login.');
            toggleAuth(false);
        } else {
            const data = await response.json();
            alert(data.error);
        }
    } catch (err) {
        console.error(err);
    }
}

function logout() {
    localStorage.removeItem('neo_token');
    window.location.reload();
}

function showDashboard() {
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('dashboard-screen').classList.remove('hidden');
    fetchUserData();
    fetchTransactions();
}

async function fetchUserData() {
    const response = await fetch(`${API_URL}/api/user/details`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await response.json();
    if (response.ok) {
        document.getElementById('user-name').textContent = data.name;
        document.getElementById('user-balance').textContent = data.balance.toFixed(2);
        document.getElementById('user-account-num').textContent = data.account_number.replace(/\d(?=\d{4})/g, "X ");

        // Profile fields
        document.getElementById('profile-name').textContent = data.name;
        document.getElementById('profile-email').textContent = data.email;
        document.getElementById('profile-acc').textContent = data.account_number;
        document.getElementById('profile-card').textContent = data.card_number.replace(/\d(?=\d{4})/g, "X ");
    }
}

async function fetchTransactions() {
    const response = await fetch(`${API_URL}/api/user/transactions`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await response.json();
    const container = document.getElementById('tx-container');

    if (response.ok && data.length > 0) {
        container.innerHTML = data.map(tx => `
            <div class="transaction-item">
                <div>
                    <strong>${tx.type} to ${tx.target}</strong><br>
                    <small style="color: grey">${new Date(tx.date).toLocaleDateString()}</small>
                </div>
                <div class="${tx.type === 'Transfer' ? 'amount-negative' : 'amount-positive'}">
                    ${tx.type === 'Transfer' ? '-' : '+'}$${tx.amount.toFixed(2)}
                </div>
            </div>
        `).join('');
    }
}

// Transfer Flow
let pendingTransfer = null;

async function requestTransfer() {
    const type = document.getElementById('transfer-type').value;
    const target = document.getElementById('transfer-target').value;
    const amount = parseFloat(document.getElementById('transfer-amount').value);

    if (!target || isNaN(amount) || amount <= 0) {
        alert('Please enter valid transfer details');
        return;
    }

    const response = await fetch(`${API_URL}/api/transfer/request`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ amount, target: `${type}: ${target}` })
    });

    if (response.ok) {
        document.getElementById('2fa-modal').style.display = 'flex';
    } else {
        const data = await response.json();
        alert(data.error);
    }
}

async function confirmTransfer() {
    const otpInput = document.getElementById('otp-input').value;

    const response = await fetch(`${API_URL}/api/transfer/confirm`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ otpInput })
    });

    const data = await response.json();
    if (response.ok) {
        alert('Transfer Successful!');
        close2FA();
        fetchUserData();
        fetchTransactions();
        // Clear form
        document.getElementById('transfer-target').value = '';
        document.getElementById('transfer-amount').value = '';
        document.getElementById('otp-input').value = '';
    } else {
        alert(data.error);
    }
}

function close2FA() {
    document.getElementById('2fa-modal').style.display = 'none';
}
