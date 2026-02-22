const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET_KEY = 'neo-bank-secret-key';

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database setup
const db = new sqlite3.Database(':memory:', (err) => {
    if (err) {
        console.error('Error opening database', err);
    } else {
        console.log('Connected to the in-memory SQLite database.');
        createTables();
    }
});

function createTables() {
    db.serialize(() => {
        // Users Table
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            email TEXT UNIQUE,
            password TEXT,
            account_number TEXT UNIQUE,
            card_number TEXT UNIQUE,
            pin TEXT,
            balance REAL DEFAULT 1000.00
        )`);

        // Transactions Table
        db.run(`CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            type TEXT, -- 'Transfer', 'Deposit', 'Withdrawal'
            amount REAL,
            target TEXT,
            date DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )`);

        // Seed some data
        const hash = bcrypt.hashSync('password123', 10);
        db.run(`INSERT INTO users (name, email, password, account_number, card_number, pin, balance) 
                VALUES ('John Doe', 'john@example.com', ?, '1234567890', '4321567812340000', '1234', 5420.50)`, [hash]);
    });
}

// Routes
app.post('/api/signup', (req, res) => {
    const { name, email, password, accountNumber, cardNumber, pin } = req.body;
    const hashedPassword = bcrypt.hashSync(password, 10);

    // In a real app, you'd verify if account/card exists in bank system first
    // Here we just save it
    db.run(`INSERT INTO users (name, email, password, account_number, card_number, pin) VALUES (?, ?, ?, ?, ?, ?)`,
        [name, email, hashedPassword, accountNumber, cardNumber, pin],
        function (err) {
            if (err) {
                return res.status(400).json({ error: 'User already exists or invalid data' });
            }
            res.json({ message: 'User registered successfully', userId: this.lastID });
        }
    );
});

app.post('/api/login', (req, res) => {
    const { identifier, password } = req.body; // identifier can be account number or card number

    db.get(`SELECT * FROM users WHERE account_number = ? OR card_number = ?`, [identifier, identifier], (err, user) => {
        if (err || !user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        if (bcrypt.compareSync(password, user.password)) {
            const token = jwt.sign({ id: user.id, name: user.name }, SECRET_KEY, { expiresIn: '1h' });
            res.json({ token, user: { name: user.name, account_number: user.account_number, balance: user.balance } });
        } else {
            res.status(401).json({ error: 'Invalid credentials' });
        }
    });
});

app.get('/api/user/details', verifyToken, (req, res) => {
    db.get(`SELECT name, email, account_number, card_number, balance FROM users WHERE id = ?`, [req.userId], (err, user) => {
        if (err || !user) return res.status(404).json({ error: 'User not found' });
        res.json(user);
    });
});

app.get('/api/user/transactions', verifyToken, (req, res) => {
    db.all(`SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC LIMIT 10`, [req.userId], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// 2FA Mocking for Transfer
const otps = new Map(); // Map to store OTPs temporarily

app.post('/api/transfer/request', verifyToken, (req, res) => {
    const { amount, target } = req.body;
    // Generate a 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = Date.now() + 5 * 60 * 1000; // 5 mins

    otps.set(req.userId, { otp, expiry, amount, target });

    // In real app, send via SMS/Email
    console.log(`[2FA] OTP for user ${req.userId}: ${otp}`);
    res.json({ message: 'OTP sent to your registered mobile number' });
});

app.post('/api/transfer/confirm', verifyToken, (req, res) => {
    const { otpInput } = req.body;
    const record = otps.get(req.userId);

    if (!record) return res.status(400).json({ error: 'No pending transfer' });
    if (Date.now() > record.expiry) {
        otps.delete(req.userId);
        return res.status(400).json({ error: 'OTP expired' });
    }

    if (record.otp === otpInput) {
        // Process transfer
        const { amount, target } = record;

        db.get(`SELECT balance FROM users WHERE id = ?`, [req.userId], (err, user) => {
            if (user.balance < amount) {
                return res.status(400).json({ error: 'Insufficient funds' });
            }

            const newBalance = user.balance - amount;

            db.serialize(() => {
                db.run(`UPDATE users SET balance = ? WHERE id = ?`, [newBalance, req.userId]);
                db.run(`INSERT INTO transactions (user_id, type, amount, target) VALUES (?, 'Transfer', ?, ?)`,
                    [req.userId, amount, target]);
            });

            otps.delete(req.userId);
            res.json({ message: 'Transfer successful', newBalance });
        });
    } else {
        res.status(400).json({ error: 'Invalid OTP' });
    }
});

// Middleware to verify JWT
function verifyToken(req, res, next) {
    const token = req.headers['authorization'];
    if (!token) return res.status(403).json({ error: 'No token provided' });

    jwt.verify(token.split(' ')[1], SECRET_KEY, (err, decoded) => {
        if (err) return res.status(500).json({ error: 'Failed to authenticate token' });
        req.userId = decoded.id;
        next();
    });
}

app.listen(PORT, () => {
    console.log(`Neo-Bank Server running on http://localhost:${PORT}`);
});
