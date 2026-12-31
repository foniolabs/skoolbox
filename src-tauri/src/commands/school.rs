//! The school this computer belongs to. Its details print at the top of every exam paper.
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::connection::DbState;

const MAX_LOGO: usize = 2_000_000;

#[derive(Serialize, Deserialize, Default, Debug, PartialEq, Clone)]
pub struct School {
    pub name: String,
    pub address: String,
    pub contact: String,
    pub motto: String,
    /// The picture itself, as a data URL, so nothing breaks if the file is moved.
    pub logo: String,
}

#[derive(Serialize)]
pub struct SchoolInfo {
    school: School,
    can_edit: bool,
    admin_name: String,
}

/// The first teacher account made on this computer looks after the school details.
fn admin(conn: &Connection) -> Result<Option<(String, String)>, String> {
    conn.query_row(
        "SELECT id, full_name FROM users WHERE role = 'teacher' ORDER BY rowid LIMIT 1",
        [],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn read(conn: &Connection) -> Result<School, String> {
    let get = |key: &str| -> Result<String, String> {
        conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| row.get(0))
            .optional()
            .map(Option::unwrap_or_default)
            .map_err(|e| e.to_string())
    };
    let name = get("school_name")?;
    Ok(School {
        // Older installs were seeded with the demo name; a real school should not print it.
        name: if name == "SkoolBox Demo School" { String::new() } else { name },
        address: get("school_address")?,
        contact: get("school_contact")?,
        motto: get("school_motto")?,
        logo: get("school_logo")?,
    })
}

fn write(conn: &mut Connection, user_id: &str, school: &School) -> Result<(), String> {
    match admin(conn)? {
        Some((id, _)) if id == user_id => {}
        Some((_, name)) => return Err(format!("Only {name} can change the school details.")),
        None => return Err("Create an account first.".into()),
    }
    if school.name.trim().is_empty() {
        return Err("Enter the school's name.".into());
    }
    if !school.logo.is_empty() && (!school.logo.starts_with("data:image/") || school.logo.len() > MAX_LOGO) {
        return Err("That logo could not be used. Try a smaller PNG or JPG picture.".into());
    }
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for (key, value) in [
        ("school_name", &school.name),
        ("school_address", &school.address),
        ("school_contact", &school.contact),
        ("school_motto", &school.motto),
        ("school_logo", &school.logo),
    ] {
        tx.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2",
            params![key, value.trim()],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn get_school(db: State<DbState>, user_id: String) -> Result<SchoolInfo, String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;
    let admin = admin(&conn)?;
    Ok(SchoolInfo {
        school: read(&conn)?,
        can_edit: admin.as_ref().is_some_and(|(id, _)| *id == user_id),
        admin_name: admin.map(|(_, name)| name).unwrap_or_default(),
    })
}

#[tauri::command(async)]
pub fn save_school(db: State<DbState>, user_id: String, school: School) -> Result<(), String> {
    let mut conn = db.db.lock().map_err(|e| e.to_string())?;
    write(&mut conn, &user_id, &school)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_first_teacher_changes_the_school() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE users (id TEXT PRIMARY KEY, full_name TEXT, role TEXT);
             CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
             INSERT INTO settings VALUES ('school_name', 'SkoolBox Demo School');
             INSERT INTO users VALUES ('s', 'Pupil', 'student'), ('z', 'Head', 'teacher'), ('a', 'Other', 'teacher');",
        )
        .unwrap();
        assert_eq!(read(&conn).unwrap(), School::default());

        let school = School { name: "Firm Foundation".into(), logo: "data:image/png;base64,AA".into(), ..Default::default() };
        assert!(write(&mut conn, "a", &school).unwrap_err().contains("Head"));
        write(&mut conn, "z", &school).unwrap();
        assert_eq!(read(&conn).unwrap(), school);

        assert!(write(&mut conn, "z", &School::default()).is_err());
        let bad = School { logo: "https://example.com/a.png".into(), ..school.clone() };
        assert!(write(&mut conn, "z", &bad).is_err());
        assert_eq!(read(&conn).unwrap(), school);
    }
}
