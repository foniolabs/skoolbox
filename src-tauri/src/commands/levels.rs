use crate::db::DbState;
use rusqlite::Connection;
use serde::Serialize;
use tauri::State;
use uuid::Uuid;

/// One reading or maths level check of one pupil. Checks are never overwritten,
/// so a pupil's first and latest levels can be compared.
#[derive(Debug, Clone, Serialize)]
pub struct LevelCheck {
    pub id: String,
    pub student_id: String,
    /// 'reading' | 'numeracy'
    pub subject: String,
    /// 0 (beginner) to 4 (story reading, or division)
    pub level: i32,
    /// Which set of reading and number items the child saw: 'A' | 'B'
    pub item_set: String,
    /// JSON: the tasks attempted and how many items were correct.
    pub responses: String,
    pub checked_at: String,
}

fn insert_check(
    conn: &Connection,
    student_id: &str,
    subject: &str,
    level: i32,
    item_set: &str,
    responses: &str,
) -> Result<LevelCheck, String> {
    if subject != "reading" && subject != "numeracy" {
        return Err("Subject must be 'reading' or 'numeracy'.".to_string());
    }
    if !(0..=4).contains(&level) {
        return Err("Level must be between 0 and 4.".to_string());
    }
    if item_set != "A" && item_set != "B" {
        return Err("Item set must be 'A' or 'B'.".to_string());
    }
    let known: i64 = conn
        .query_row("SELECT COUNT(*) FROM students WHERE id = ?1", [student_id], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if known == 0 {
        return Err("Student not found.".to_string());
    }

    let id = Uuid::new_v4().to_string();
    let checked_at = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO level_checks (id, student_id, subject, level, item_set, responses, checked_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        rusqlite::params![&id, student_id, subject, level, item_set, responses, &checked_at],
    )
    .map_err(|e| e.to_string())?;

    Ok(LevelCheck {
        id,
        student_id: student_id.to_string(),
        subject: subject.to_string(),
        level,
        item_set: item_set.to_string(),
        responses: responses.to_string(),
        checked_at,
    })
}

/// Every check, oldest first.
fn list_checks(conn: &Connection) -> Result<Vec<LevelCheck>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, student_id, subject, level, item_set, responses, checked_at
             FROM level_checks ORDER BY checked_at, rowid",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(LevelCheck {
                id: row.get(0)?,
                student_id: row.get(1)?,
                subject: row.get(2)?,
                level: row.get(3)?,
                item_set: row.get(4)?,
                responses: row.get(5)?,
                checked_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn save_level_check(
    db: State<DbState>,
    student_id: String,
    subject: String,
    level: i32,
    item_set: String,
    responses: String,
) -> Result<LevelCheck, String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;
    insert_check(&conn, &student_id, &subject, level, &item_set, &responses)
}

#[tauri::command(async)]
pub fn get_level_checks(db: State<DbState>) -> Result<Vec<LevelCheck>, String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;
    list_checks(&conn)
}

/// Remove a check recorded by mistake.
#[tauri::command(async)]
pub fn delete_level_check(db: State<DbState>, check_id: String) -> Result<(), String> {
    let conn = db.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM level_checks WHERE id = ?1", [&check_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db_with_pupil() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::init_db(&conn).unwrap();
        conn.execute(
            "INSERT INTO students (id, full_name, class_level) VALUES ('p1', 'Test Pupil', 'Pry 3')",
            [],
        )
        .unwrap();
        conn
    }

    #[test]
    fn keeps_every_check_oldest_first() {
        let conn = db_with_pupil();
        insert_check(&conn, "p1", "reading", 1, "A", "[]").unwrap();
        insert_check(&conn, "p1", "reading", 3, "B", "[]").unwrap();
        let levels: Vec<i32> = list_checks(&conn).unwrap().iter().map(|c| c.level).collect();
        assert_eq!(levels, vec![1, 3]);
    }

    #[test]
    fn rejects_bad_input() {
        let conn = db_with_pupil();
        assert!(insert_check(&conn, "p1", "science", 1, "A", "[]").is_err());
        assert!(insert_check(&conn, "p1", "reading", 5, "A", "[]").is_err());
        assert!(insert_check(&conn, "p1", "reading", 1, "C", "[]").is_err());
        assert!(insert_check(&conn, "nobody", "reading", 1, "A", "[]").is_err());
        assert!(list_checks(&conn).unwrap().is_empty());
    }

    #[test]
    fn deleting_a_pupil_removes_their_checks() {
        let conn = db_with_pupil();
        insert_check(&conn, "p1", "numeracy", 2, "A", "[]").unwrap();
        crate::commands::auth::cascade_delete_student(&conn, "p1").unwrap();
        assert!(list_checks(&conn).unwrap().is_empty());
    }
}
