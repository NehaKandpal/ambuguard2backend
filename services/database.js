const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const bcrypt = require("bcryptjs");

class DatabaseManager {
    constructor() {
        this.db = new sqlite3.Database(
            path.join(__dirname, "../ambulance.db"),
            (err) => {
                if (err) console.error("DB error:", err);
                else console.log("✅ SQLite connected");
            }
        );
    }

    init() {
        this.db.serialize(() => {
            // Users table
            this.db.run(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT CHECK(role IN ('ambulance', 'admin', 'guest')),
          ambulance_id INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

            // Signals table
            this.db.run(`
        CREATE TABLE IF NOT EXISTS signals (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          latitude REAL NOT NULL,
          longitude REAL NOT NULL,
          geofence_radius INTEGER DEFAULT 150,
          status TEXT CHECK(status IN ('RED', 'GREEN', 'AMBER')) DEFAULT 'RED',
          mqtt_topic TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

            // Ambulances table
            this.db.run(`
        CREATE TABLE IF NOT EXISTS ambulances (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          driver_id INTEGER NOT NULL,
          current_latitude REAL,
          current_longitude REAL,
          destination_lat REAL,
          destination_lon REAL,
          status TEXT CHECK(status IN ('idle', 'emergency', 'in_transit')) DEFAULT 'idle',
          started_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

            // Incidents table
            this.db.run(`
        CREATE TABLE IF NOT EXISTS incidents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ambulance_id INTEGER NOT NULL,
          signal_id INTEGER NOT NULL,
          event_type TEXT,
          triggered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          cleared_at DATETIME,
          details TEXT,
          FOREIGN KEY(ambulance_id) REFERENCES ambulances(id),
          FOREIGN KEY(signal_id) REFERENCES signals(id)
        )
      `);

            console.log("📊 Database tables initialized");

            // Insert demo data
            this.insertDemoData();
        });
    }

    insertDemoData() {
        // Check if demo data already exists (synchronous with serialize)
        this.db.get(
            "SELECT COUNT(*) as count FROM users WHERE username = 'ambu1'",
            (err, row) => {
                if (err) {
                    console.error("Database error checking users:", err);
                    return;
                }

                // Only insert if no users exist
                if (!row || row.count === 0) {
                    // Insert demo users with hashed passwords
                    const hashedPassword1 = bcrypt.hashSync("emergency123", 10);
                    const hashedPassword2 = bcrypt.hashSync("emergency456", 10);
                    const hashedPasswordAdmin = bcrypt.hashSync("admin@2026", 10);

                    this.db.run(
                        "INSERT INTO users (username, password_hash, role, ambulance_id) VALUES (?, ?, ?, ?)",
                        ["ambu1", hashedPassword1, "ambulance", 1],
                        function (err) {
                            if (err) {
                                console.error("Error creating ambu1:", err);
                            } else {
                                console.log("✅ Demo user ambu1 created (password: emergency123)");
                            }
                        }
                    );

                    this.db.run(
                        "INSERT INTO users (username, password_hash, role, ambulance_id) VALUES (?, ?, ?, ?)",
                        ["ambu2", hashedPassword2, "ambulance", 2],
                        function (err) {
                            if (err) {
                                console.error("Error creating ambu2:", err);
                            } else {
                                console.log("✅ Demo user ambu2 created (password: emergency456)");
                            }
                        }
                    );

                    this.db.run(
                        "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
                        ["admin", hashedPasswordAdmin, "admin"],
                        function (err) {
                            if (err) {
                                console.error("Error creating admin:", err);
                            } else {
                                console.log("✅ Demo user admin created (password: admin@2026)");
                            }
                        }
                    );

                    // Insert demo signals
                    const signals = [
                        {
                            name: "Signal 1",
                            lat: 28.6575,
                            lon: 77.231,
                            radius: 150,
                            topic: "ambulance/signal/1/command",
                        },
                        {
                            name: "Signal 2",
                            lat: 28.659,
                            lon: 77.233,
                            radius: 150,
                            topic: "ambulance/signal/2/command",
                        },
                        {
                            name: "Signal 3",
                            lat: 28.661,
                            lon: 77.235,
                            radius: 150,
                            topic: "ambulance/signal/3/command",
                        },
                    ];

                    signals.forEach((signal) => {
                        this.db.run(
                            "INSERT INTO signals (name, latitude, longitude, geofence_radius, mqtt_topic) VALUES (?, ?, ?, ?, ?)",
                            [signal.name, signal.lat, signal.lon, signal.radius, signal.topic],
                            function (err) {
                                if (err) {
                                    console.error("Error creating signal:", err);
                                }
                            }
                        );
                    });

                    console.log("✅ Demo signals creation queued");
                }
            }
        );
    }

    run(query, params = []) {
        return new Promise((resolve, reject) => {
            this.db.run(query, params, function (err) {
                if (err) reject(err);
                else resolve({ id: this.lastID, changes: this.changes });
            });
        });
    }

    get(query, params = []) {
        return new Promise((resolve, reject) => {
            this.db.get(query, params, (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
    }

    all(query, params = []) {
        return new Promise((resolve, reject) => {
            this.db.all(query, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    }

    logIncident(ambulanceId, signalId, eventType) {
        this.db.run(
            "INSERT INTO incidents (ambulance_id, signal_id, event_type) VALUES (?, ?, ?)",
            [ambulanceId, signalId, eventType],
            (err) => {
                if (err) console.error("Incident log error:", err);
                else console.log("📝 Incident logged:", ambulanceId, signalId);
            }
        );
    }

    close() {
        this.db.close();
    }
}

module.exports = DatabaseManager;
