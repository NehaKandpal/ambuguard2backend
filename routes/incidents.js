const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";

// Middleware to verify token
const verifyToken = (req, res, next) => {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
        return res.status(401).json({ error: "No token provided" });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        res.status(401).json({ error: "Invalid token" });
    }
};

// Get incident log
router.get("/log", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;
        const limit = req.query.limit || 50;

        const incidents = await db.all(
            `SELECT i.*, a.id as ambulance_id, s.name as signal_name 
       FROM incidents i
       LEFT JOIN ambulances a ON i.ambulance_id = a.id
       LEFT JOIN signals s ON i.signal_id = s.id
       ORDER BY i.triggered_at DESC
       LIMIT ?`,
            [limit]
        );

        res.json(incidents);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get incidents for specific ambulance
router.get("/ambulance/:id", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;

        const incidents = await db.all(
            `SELECT i.*, s.name as signal_name
       FROM incidents i
       LEFT JOIN signals s ON i.signal_id = s.id
       WHERE i.ambulance_id = ?
       ORDER BY i.triggered_at DESC`,
            [req.params.id]
        );

        res.json(incidents);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get incidents for specific signal
router.get("/signal/:id", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;

        const incidents = await db.all(
            `SELECT i.*, a.id as ambulance_id
       FROM incidents i
       LEFT JOIN ambulances a ON i.ambulance_id = a.id
       WHERE i.signal_id = ?
       ORDER BY i.triggered_at DESC`,
            [req.params.id]
        );

        res.json(incidents);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get system statistics
router.get("/stats/summary", verifyToken, async (req, res) => {
    try {
        const db = req.app.locals.db;

        const totalIncidents = await db.get(
            "SELECT COUNT(*) as count FROM incidents"
        );
        const todayIncidents = await db.get(
            "SELECT COUNT(*) as count FROM incidents WHERE DATE(triggered_at) = DATE('now')"
        );
        const avgResponseTime = await db.get(
            "SELECT AVG(julianday(cleared_at) - julianday(triggered_at)) * 24 * 60 as minutes FROM incidents WHERE cleared_at IS NOT NULL"
        );

        res.json({
            total_incidents: totalIncidents.count,
            today_incidents: todayIncidents.count,
            avg_response_time_minutes: avgResponseTime.minutes || 0,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
