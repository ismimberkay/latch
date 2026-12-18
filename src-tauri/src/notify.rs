use crate::models::ToastPayload;
use crate::windows;
use std::collections::VecDeque;
use std::sync::RwLock;
use tauri::{AppHandle, Emitter, Manager};

const MAX_ACTIVE_TOASTS: usize = 5;

#[derive(Default)]
pub struct ActiveToastState(pub RwLock<VecDeque<ToastPayload>>);

impl ActiveToastState {
    pub fn push(&self, payload: ToastPayload) -> Result<(), String> {
        let mut queue = self
            .0
            .write()
            .map_err(|_| "toast state lock poisoned".to_string())?;

        if let Some(ref task_id) = payload.task_id {
            if let Some(existing) = queue
                .iter_mut()
                .find(|item| item.task_id.as_deref() == Some(task_id.as_str()))
            {
                *existing = payload;
                return Ok(());
            }
        }

        while queue.len() >= MAX_ACTIVE_TOASTS {
            queue.pop_back();
        }
        queue.push_front(payload);
        Ok(())
    }

    pub fn list(&self) -> Result<Vec<ToastPayload>, String> {
        let queue = self
            .0
            .read()
            .map_err(|_| "toast state lock poisoned".to_string())?;
        Ok(queue.iter().cloned().collect())
    }

    pub fn dismiss(&self, toast_id: &str) -> Result<usize, String> {
        let mut queue = self
            .0
            .write()
            .map_err(|_| "toast state lock poisoned".to_string())?;
        queue.retain(|item| item.id != toast_id);
        Ok(queue.len())
    }

    pub fn clear(&self) -> Result<(), String> {
        let mut queue = self
            .0
            .write()
            .map_err(|_| "toast state lock poisoned".to_string())?;
        queue.clear();
        Ok(())
    }

    pub fn remove_by_task_ids(&self, task_ids: &[String]) -> Result<(bool, usize), String> {
        if task_ids.is_empty() {
            let queue = self
                .0
                .read()
                .map_err(|_| "toast state lock poisoned".to_string())?;
            return Ok((false, queue.len()));
        }
        let mut queue = self
            .0
            .write()
            .map_err(|_| "toast state lock poisoned".to_string())?;
        let before = queue.len();
        queue.retain(|item| match item.task_id.as_ref() {
            Some(tid) => !task_ids.iter().any(|target| target == tid),
            None => true,
        });
        let removed = queue.len() < before;
        Ok((removed, queue.len()))
    }
}

pub fn dispatch_alert(app: &AppHandle, payload: ToastPayload) {
    let state = app.state::<ActiveToastState>();
    let _ = state.push(payload);
    windows::show_toast_overlay(app);
    let _ = app.emit("toast://updated", ());
}

pub fn dismiss_toasts_for_tasks(app: &AppHandle, task_ids: &[String]) {
    if task_ids.is_empty() {
        return;
    }
    let state = app.state::<ActiveToastState>();
    if let Ok((true, remaining)) = state.remove_by_task_ids(task_ids) {
        if remaining == 0 {
            windows::destroy_toast_overlay(app);
        } else {
            let _ = app.emit("toast://updated", ());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::Priority;

    fn sample_toast(id: &str, task_id: Option<&str>, title: &str) -> ToastPayload {
        ToastPayload {
            id: id.to_string(),
            task_id: task_id.map(str::to_string),
            header: "Reminder".to_string(),
            title: title.to_string(),
            notes: String::new(),
            priority: Priority::Medium,
            is_missed: false,
            is_test: false,
        }
    }

    #[test]
    fn updates_existing_task_in_place() {
        let state = ActiveToastState::default();
        state
            .push(sample_toast("t1", Some("task-1"), "Old title"))
            .unwrap();
        state
            .push(sample_toast("t2", Some("task-1"), "New title"))
            .unwrap();
        let items = state.list().unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, "t2");
        assert_eq!(items[0].title, "New title");
    }

    #[test]
    fn caps_queue_at_five_items() {
        let state = ActiveToastState::default();
        for i in 0..7 {
            let id = format!("id-{i}");
            let tid = format!("task-{i}");
            state.push(sample_toast(&id, Some(&tid), &id)).unwrap();
        }
        let items = state.list().unwrap();
        assert_eq!(items.len(), 5);
        assert_eq!(items[0].id, "id-6");
        assert_eq!(items[4].id, "id-2");
    }

    #[test]
    fn dismiss_removes_matching_toast() {
        let state = ActiveToastState::default();
        state.push(sample_toast("a", None, "A")).unwrap();
        state.push(sample_toast("b", None, "B")).unwrap();
        let remaining = state.dismiss("a").unwrap();
        assert_eq!(remaining, 1);
        assert_eq!(state.list().unwrap()[0].id, "b");
    }
}
