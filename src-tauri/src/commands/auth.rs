use crate::db::DbState;
use crate::models::*;
use tauri::State;
use uuid::Uuid;

#[tauri::command(async)]
pub fn login(
    db: State<DbState>,
    username: String,
    password: String,
) -> Result<LoginResponse, String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;

    let result = conn.query_row(
        "SELECT id, username, password_hash, full_name, role, student_id, created_at FROM users WHERE username = ?1",
        [&username],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, Option<String>>(5)?,
                row.get::<_, String>(6)?,
            ))
        },
    );

    match result {
        Ok((id, uname, hash, full_name, role, student_id, created_at)) => {
            let valid = bcrypt::verify(&password, &hash).unwrap_or(false);

            // Block suspended students from signing in.
            if valid {
                if let Some(ref sid) = student_id {
                    let status: String = conn
                        .query_row(
                            "SELECT status FROM students WHERE id = ?1",
                            [sid],
                            |row| row.get(0),
                        )
                        .unwrap_or_else(|_| "active".to_string());
                    if status == "suspended" {
                        return Ok(LoginResponse {
                            user: User {
                                id: String::new(),
                                username: String::new(),
                                full_name: String::new(),
                                role: String::new(),
                                student_id: None,
                                created_at: String::new(),
                            },
                            success: false,
                            message: "This account has been suspended. Please contact your teacher.".to_string(),
                        });
                    }
                }
            }

            if valid {
                Ok(LoginResponse {
                    user: User {
                        id,
                        username: uname,
                        full_name,
                        role,
                        student_id,
                        created_at,
                    },
                    success: true,
                    message: "Login successful".to_string(),
                })
            } else {
                Ok(LoginResponse {
                    user: User {
                        id: String::new(),
                        username: String::new(),
                        full_name: String::new(),
                        role: String::new(),
                        student_id: None,
                        created_at: String::new(),
                    },
                    success: false,
                    message: "Incorrect password".to_string(),
                })
            }
        }
        Err(_) => Ok(LoginResponse {
            user: User {
                id: String::new(),
                username: String::new(),
                full_name: String::new(),
                role: String::new(),
                student_id: None,
                created_at: String::new(),
            },
            success: false,
            message: "User not found".to_string(),
        }),
    }
}

#[tauri::command(async)]
pub fn register(
    db: State<DbState>,
    username: String,
    password: String,
    full_name: String,
    role: String,
    class_level: Option<String>,
) -> Result<LoginResponse, String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;

    // Check if username already exists
    let exists: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM users WHERE username = ?1",
            [&username],
            |row| row.get::<_, i32>(0),
        )
        .map(|c| c > 0)
        .unwrap_or(false);

    if exists {
        return Ok(LoginResponse {
            user: User {
                id: String::new(),
                username: String::new(),
                full_name: String::new(),
                role: String::new(),
                student_id: None,
                created_at: String::new(),
            },
            success: false,
            message: "Username already taken".to_string(),
        });
    }

    let hash = bcrypt::hash(&password, 10).map_err(|e| e.to_string())?;
    let user_id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    // If student, also create a student record
    let student_id = if role == "student" {
        let sid = Uuid::new_v4().to_string();
        let cl = class_level.unwrap_or_else(|| "Pry 5".to_string());
        conn.execute(
            "INSERT INTO students (id, full_name, class_level) VALUES (?1, ?2, ?3)",
            rusqlite::params![&sid, &full_name, &cl],
        )
        .map_err(|e| e.to_string())?;
        Some(sid)
    } else {
        None
    };

    conn.execute(
        "INSERT INTO users (id, username, password_hash, full_name, role, student_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        rusqlite::params![&user_id, &username, &hash, &full_name, &role, &student_id, &now],
    )
    .map_err(|e| e.to_string())?;

    Ok(LoginResponse {
        user: User {
            id: user_id,
            username,
            full_name,
            role,
            student_id,
            created_at: now,
        },
        success: true,
        message: "Account created successfully".to_string(),
    })
}

#[tauri::command(async)]
pub fn get_all_users(db: State<DbState>) -> Result<Vec<User>, String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, username, full_name, role, student_id, created_at FROM users ORDER BY role, full_name")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(User {
                id: row.get(0)?,
                username: row.get(1)?,
                full_name: row.get(2)?,
                role: row.get(3)?,
                student_id: row.get(4)?,
                created_at: row.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut users = Vec::new();
    for row in rows {
        users.push(row.map_err(|e| e.to_string())?);
    }
    Ok(users)
}

/// Remove a student and every record that references them, on a single
/// connection. Keeps the DB consistent so deleted students don't linger on the
/// dashboard/monitor views (which read the `students` table).
pub(crate) fn cascade_delete_student(conn: &rusqlite::Connection, student_id: &str) -> Result<(), String> {
    for sql in [
        "DELETE FROM student_progress WHERE student_id = ?1",
        "DELETE FROM quiz_attempts WHERE student_id = ?1",
        "DELETE FROM chat_history WHERE student_id = ?1",
        "DELETE FROM student_learning_profile WHERE student_id = ?1",
        "DELETE FROM student_mistakes WHERE student_id = ?1",
        "DELETE FROM conversation_summaries WHERE student_id = ?1",
        "DELETE FROM ai_feedback WHERE student_id = ?1",
        "DELETE FROM level_checks WHERE student_id = ?1",
        "DELETE FROM users WHERE student_id = ?1",
        "DELETE FROM students WHERE id = ?1",
    ] {
        conn.execute(sql, [student_id]).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn delete_user(db: State<DbState>, user_id: String) -> Result<(), String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;

    // If this user is a student, remove their student record + data too —
    // otherwise the student lingers on the dashboard with no way to delete it.
    let student_id: Option<String> = conn
        .query_row(
            "SELECT student_id FROM users WHERE id = ?1",
            [&user_id],
            |row| row.get(0),
        )
        .ok()
        .flatten();

    if let Some(sid) = student_id {
        cascade_delete_student(&conn, &sid)?;
    } else {
        conn.execute("DELETE FROM users WHERE id = ?1", [&user_id])
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Delete a student directly (e.g. an orphaned record with no login account)
/// along with all of their associated data.
#[tauri::command(async)]
pub fn delete_student(db: State<DbState>, student_id: String) -> Result<(), String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;
    cascade_delete_student(&conn, &student_id)
}

#[tauri::command(async)]
pub fn enroll_students(
    db: State<DbState>,
    students: Vec<(String, String, String)>, // (full_name, username, class_level)
    default_password: String,
) -> Result<Vec<User>, String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;
    let hash = bcrypt::hash(&default_password, 10).map_err(|e| e.to_string())?;
    let now = chrono::Utc::now().to_rfc3339();
    let mut enrolled = Vec::new();

    for (full_name, username, class_level) in &students {
        // Check if username exists
        let exists: bool = conn
            .query_row(
                "SELECT COUNT(*) FROM users WHERE username = ?1",
                [username],
                |row| row.get::<_, i32>(0),
            )
            .map(|c| c > 0)
            .unwrap_or(false);

        if exists {
            continue; // Skip duplicates
        }

        let user_id = Uuid::new_v4().to_string();
        let student_id = Uuid::new_v4().to_string();

        // Create student record
        conn.execute(
            "INSERT INTO students (id, full_name, class_level) VALUES (?1, ?2, ?3)",
            rusqlite::params![&student_id, full_name, class_level],
        )
        .map_err(|e| e.to_string())?;

        // Create user account
        conn.execute(
            "INSERT INTO users (id, username, password_hash, full_name, role, student_id, created_at) VALUES (?1, ?2, ?3, ?4, 'student', ?5, ?6)",
            rusqlite::params![&user_id, username, &hash, full_name, &student_id, &now],
        )
        .map_err(|e| e.to_string())?;

        enrolled.push(User {
            id: user_id,
            username: username.clone(),
            full_name: full_name.clone(),
            role: "student".to_string(),
            student_id: Some(student_id),
            created_at: now.clone(),
        });
    }

    Ok(enrolled)
}
