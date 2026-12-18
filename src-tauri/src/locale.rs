use crate::models::Language;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TrayCopy {
    pub quick_capture: &'static str,
    pub open_latch: &'static str,
    pub active_items_prefix: &'static str,
    pub snooze_last_10m: &'static str,
    pub snooze_last_1h: &'static str,
    pub quiet_hours_1h: &'static str,
    pub start_on_login: &'static str,
    pub quit_latch: &'static str,
}

impl TrayCopy {
    pub fn active_items(&self, count: usize) -> String {
        format!("{}{}", self.active_items_prefix, count)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AlertCopy {
    pub reminder_title: &'static str,
    pub missed_title: &'static str,
    pub check_title: &'static str,
    pub check_body: &'static str,
}

const TRAY_EN: TrayCopy = TrayCopy {
    quick_capture: "Quick Capture",
    open_latch: "Open Latch",
    active_items_prefix: "Active Items: ",
    snooze_last_10m: "Snooze Last Alert (10m)",
    snooze_last_1h: "Snooze Last Alert (1h)",
    quiet_hours_1h: "Quiet Hours (1h)",
    start_on_login: "Start on Windows Login",
    quit_latch: "Quit Latch",
};

const TRAY_TR: TrayCopy = TrayCopy {
    quick_capture: "Hızlı Not / Hatırlatıcı",
    open_latch: "Latch'i Aç",
    active_items_prefix: "Bekleyen İş: ",
    snooze_last_10m: "Son Uyarıyı 10 Dk Ertele",
    snooze_last_1h: "Son Uyarıyı 1 Saat Ertele",
    quiet_hours_1h: "Sessiz Mod (1 Saat)",
    start_on_login: "Windows Açılışında Başlat",
    quit_latch: "Latch'ten Çık",
};

const ALERT_EN: AlertCopy = AlertCopy {
    reminder_title: "Latch Reminder",
    missed_title: "Missed Reminder",
    check_title: "Latch Notification & Sound Check",
    check_body: "Notifications and custom sound are working.",
};

const ALERT_TR: AlertCopy = AlertCopy {
    reminder_title: "Latch Hatırlatıcı",
    missed_title: "Kaçırılan Hatırlatıcı",
    check_title: "Latch Bildirim ve Ses Denemesi",
    check_body: "Sistem bildirimi ve özel ses sorunsuz çalışıyor.",
};

pub fn tray_tooltip(language: &Language, active: usize, overdue: usize) -> String {
    match language {
        Language::En => {
            if overdue > 0 {
                format!(
                    "Latch — Double-click to open ({active} active) • {overdue} overdue!"
                )
            } else {
                format!("Latch — Double-click to open ({active} active)")
            }
        }
        Language::Tr => {
            if overdue > 0 {
                format!(
                    "Latch — Açmak için çift tıklayın ({active} bekleyen) • {overdue} gecikmiş!"
                )
            } else {
                format!("Latch — Açmak için çift tıklayın ({active} bekleyen)")
            }
        }
    }
}

pub fn tray_copy(language: &Language) -> TrayCopy {
    match language {
        Language::En => TRAY_EN,
        Language::Tr => TRAY_TR,
    }
}

pub fn alert_copy(language: &Language) -> AlertCopy {
    match language {
        Language::En => ALERT_EN,
        Language::Tr => ALERT_TR,
    }
}
