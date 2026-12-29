use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    Tr,
    En,
}

impl Default for Language {
    fn default() -> Self {
        Self::Tr
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Priority {
    Low,
    Medium,
    High,
}

impl Default for Priority {
    fn default() -> Self {
        Self::Medium
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Recurrence {
    None,
    Daily,
    Weekly,
    Weekdays,
    Monthly,
}

impl Default for Recurrence {
    fn default() -> Self {
        Self::None
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Task {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub priority: Priority,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub remind_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub recurrence: Recurrence,
    #[serde(default)]
    pub recurrence_anchor_day: Option<u8>,
    #[serde(default)]
    pub recurrence_base_time: Option<String>,
    #[serde(default)]
    pub completed: bool,
    #[serde(default)]
    pub completed_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub notified_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub snoozed_count: u32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

fn default_true() -> bool {
    true
}

fn default_animations_enabled() -> bool {
    true
}

fn default_global_shortcut() -> String {
    "Alt+Space".to_string()
}

fn default_store_version() -> u32 {
    1
}

fn default_toast_duration_ms() -> u32 {
    2500
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AppSettings {
    #[serde(default)]
    pub language: Language,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default = "default_animations_enabled")]
    pub animations_enabled: bool,
    #[serde(default = "default_toast_duration_ms")]
    pub toast_duration_ms: u32,
    #[serde(default = "default_global_shortcut")]
    pub global_shortcut: String,
    #[serde(default)]
    pub shortcut_registered: bool,
    #[serde(default)]
    pub shortcut_error: Option<String>,
    #[serde(default)]
    pub autostart_enabled: bool,
    #[serde(default)]
    pub dnd_until: Option<DateTime<Utc>>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: Language::Tr,
            sound_enabled: true,
            animations_enabled: true,
            toast_duration_ms: default_toast_duration_ms(),
            global_shortcut: default_global_shortcut(),
            shortcut_registered: false,
            shortcut_error: None,
            autostart_enabled: false,
            dnd_until: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AppStore {
    #[serde(default = "default_store_version")]
    pub version: u32,
    #[serde(default)]
    pub tasks: Vec<Task>,
    #[serde(default)]
    pub settings: AppSettings,
    #[serde(default)]
    pub last_notified_task_id: Option<String>,
}

impl Default for AppStore {
    fn default() -> Self {
        Self {
            version: default_store_version(),
            tasks: Vec::new(),
            settings: AppSettings::default(),
            last_notified_task_id: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CreateTaskInput {
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub priority: Priority,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub remind_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub recurrence: Recurrence,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct UpdateTaskInput {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub priority: Priority,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub remind_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub recurrence: Recurrence,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ParsedQuickInput {
    pub title: String,
    pub remind_at: Option<DateTime<Utc>>,
    pub priority: Priority,
    pub tags: Vec<String>,
    pub recurrence: Recurrence,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ToastPayload {
    pub id: String,
    pub task_id: Option<String>,
    pub header: String,
    pub title: String,
    pub notes: String,
    pub priority: Priority,
    pub is_missed: bool,
    pub is_test: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub status: String,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub release_url: Option<String>,
    pub published_at: Option<String>,
    pub message: Option<String>,
}
