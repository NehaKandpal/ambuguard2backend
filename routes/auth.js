const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";

// Login endpoint
router.post("/login", async (req, res) => {
    try {
        const { username, password } = req.body;

        console.log("📝 Login attempt:", { username, password });

        if (!username || !password) {
            console.log("❌ Missing username or password");
            return res.status(400).json({ error: "Username and password required" });
        }

        // Demo credentials (hardcoded for now - testing only)
        const demoUsers = {
            ambu1: { password: "test123", role: "ambulance", id: 1, ambulance_id: 1 },
            ambu2: { password: "test123", role: "ambulance", id: 2, ambulance_id: 2 },
            admin: { password: "test123", role: "admin", id: 3, ambulance_id: null },
            guest: { password: "test123", role: "guest", id: 4, ambulance_id: null },
        };

        const user = demoUsers[username];

        console.log("🔍 User found:", user ? "Yes" : "No");

        if (!user) {
            console.log("❌ User not found:", username);
            return res.status(401).json({ error: "Invalid credentials" });
        }

        if (user.password !== password) {
            console.log("❌ Password mismatch. Expected:", user.password, "Got:", password);
            return res.status(401).json({ error: "Invalid credentials" });
        }

        console.log("✅ Password matched!");

        // Generate JWT token
        const token = jwt.sign(
            {
                user_id: user.id,
                username: username,
                role: user.role,
                ambulance_id: user.ambulance_id,
            },
            JWT_SECRET,
            { expiresIn: "24h" }
        );

        console.log("✅ Login successful for user:", username);

        // Return response directly (Axios wraps it in response.data)
        res.json({
            success: true,
            token,
            user: {
                id: user.id,
                username: username,
                role: user.role,
                ambulance_id: user.ambulance_id,
            },
        });
    } catch (error) {
        console.error("❌ Login error:", error);
        res.status(500).json({ error: error.message });
    }
});

// Logout endpoint (client-side, just removes token)
router.post("/logout", (req, res) => {
    res.json({ success: true, message: "Logged out successfully" });
});

// Verify token endpoint
router.get("/verify", (req, res) => {
    try {
        const token = req.headers.authorization?.split(" ")[1];

        if (!token) {
            return res.status(401).json({ error: "No token provided" });
        }

        const decoded = jwt.verify(token, JWT_SECRET);
        res.json({ valid: true, user: decoded });
    } catch (error) {
        res.status(401).json({ error: "Invalid token" });
    }
});

module.exports = router;
