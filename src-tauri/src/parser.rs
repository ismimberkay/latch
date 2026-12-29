use crate::models::{ParsedQuickInput, Priority, Recurrence};
use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, NaiveTime, TimeZone, Timelike, Utc};

pub fn parse_quick_input(raw: &str) -> ParsedQuickInput {
    parse_quick_input_with_base(raw, Local::now())
}

pub fn parse_quick_input_with_base(raw: &str, now_local: DateTime<Local>) -> ParsedQuickInput {
    let tokens: Vec<&str> = raw.split_whitespace().collect();
    let mut title_parts: Vec<&str> = Vec::new();
    let mut tags: Vec<String> = Vec::new();
    let mut priority = Priority::default();
    let mut recurrence = Recurrence::default();
    let mut parsed_date: Option<NaiveDate> = None;
    let mut parsed_date_has_year = false;
    let mut parsed_date_is_today = false;
    let mut parsed_time: Option<NaiveTime> = None;
    let mut relative_remind_at: Option<DateTime<Utc>> = None;

    let mut i = 0;
    while i < tokens.len() {
        let token = tokens[i];
        let normalized = normalize_token(token);

        if let Some(tag_raw) = token.strip_prefix('#') {
            let tag = normalize_tag(tag_raw);
            if !tag.is_empty() {
                if !tags.iter().any(|t| t == &tag) {
                    tags.push(tag);
                }
                i += 1;
                continue;
            }
        }

        if let Some(p) = parse_priority(&normalized) {
            priority = p;
            i += 1;
            continue;
        }

        if let Some(r) = parse_recurrence(&normalized) {
            recurrence = r;
            i += 1;
            continue;
        }

        if let Some(offset_dt) = parse_relative_offset(&normalized, now_local) {
            relative_remind_at = Some(offset_dt.with_timezone(&Utc));
            parsed_date = None;
            parsed_time = None;
            parsed_date_has_year = false;
            parsed_date_is_today = false;
            i += 1;
            continue;
        }

        if matches!(normalized.as_str(), "saat" | "at") {
            if let Some(next_token) = tokens.get(i + 1) {
                if let Some((hour, minute)) = parse_time_token(next_token, true) {
                    if let Some(time) = NaiveTime::from_hms_opt(hour, minute, 0) {
                        parsed_time = Some(time);
                        relative_remind_at = None;
                        i += 2;
                        continue;
                    }
                }
            }
        }

        if matches!(normalized.as_str(), "today" | "bugün" | "bugun") {
            parsed_date = Some(now_local.date_naive());
            parsed_date_has_year = true;
            parsed_date_is_today = true;
            relative_remind_at = None;
            if let Some(next_token) = tokens.get(i + 1) {
                if let Some((hour, minute)) = parse_time_token(next_token, true) {
                    if let Some(time) = NaiveTime::from_hms_opt(hour, minute, 0) {
                        parsed_time = Some(time);
                        i += 2;
                        continue;
                    }
                }
            }
            i += 1;
            continue;
        }

        if matches!(normalized.as_str(), "tomorrow" | "yarın" | "yarin") {
            parsed_date = Some(now_local.date_naive() + Duration::days(1));
            parsed_date_has_year = true;
            parsed_date_is_today = false;
            relative_remind_at = None;
            if let Some(next_token) = tokens.get(i + 1) {
                if let Some((hour, minute)) = parse_time_token(next_token, true) {
                    if let Some(time) = NaiveTime::from_hms_opt(hour, minute, 0) {
                        parsed_time = Some(time);
                        i += 2;
                        continue;
                    }
                }
            }
            i += 1;
            continue;
        }

        if let Some((hour, minute)) = parse_time_token(token, false) {
            if let Some(time) = NaiveTime::from_hms_opt(hour, minute, 0) {
                parsed_time = Some(time);
                relative_remind_at = None;
                i += 1;
                continue;
            }
        }

        if let Some((date, has_explicit_year)) = parse_explicit_date(token, now_local.year()) {
            parsed_date = Some(date);
            parsed_date_has_year = has_explicit_year;
            parsed_date_is_today = false;
            relative_remind_at = None;
            if let Some(next_token) = tokens.get(i + 1) {
                if let Some((hour, minute)) = parse_time_token(next_token, false) {
                    if let Some(time) = NaiveTime::from_hms_opt(hour, minute, 0) {
                        parsed_time = Some(time);
                        i += 2;
                        continue;
                    }
                }
            }
            i += 1;
            continue;
        }

        title_parts.push(token);
        i += 1;
    }

    let remind_at = if let Some(rel) = relative_remind_at {
        Some(rel)
    } else {
        match (parsed_date, parsed_time) {
            (Some(date), Some(time)) => {
                if parsed_date_is_today {
                    resolve_today_or_rollover(now_local, time.hour(), time.minute())
                        .map(|dt| dt.with_timezone(&Utc))
                } else {
                    resolve_local_datetime(date, time.hour(), time.minute()).map(|mut dt| {
                        if !parsed_date_has_year && dt <= now_local {
                            if let Some(next_year_date) =
                                NaiveDate::from_ymd_opt(date.year() + 1, date.month(), date.day())
                            {
                                if let Some(next_dt) = resolve_local_datetime(
                                    next_year_date,
                                    time.hour(),
                                    time.minute(),
                                ) {
                                    dt = next_dt;
                                }
                            }
                        }
                        dt.with_timezone(&Utc)
                    })
                }
            }
            (Some(date), None) => {
                if parsed_date_is_today {
                    let (hour, minute) = default_today_time(now_local);
                    resolve_local_datetime(date, hour, minute).map(|dt| dt.with_timezone(&Utc))
                } else {
                    resolve_local_datetime(date, 9, 0).map(|mut dt| {
                        if !parsed_date_has_year && dt <= now_local {
                            if let Some(next_year_date) =
                                NaiveDate::from_ymd_opt(date.year() + 1, date.month(), date.day())
                            {
                                if let Some(next_dt) =
                                    resolve_local_datetime(next_year_date, 9, 0)
                                {
                                    dt = next_dt;
                                }
                            }
                        }
                        dt.with_timezone(&Utc)
                    })
                }
            }
            (None, Some(time)) => resolve_today_or_rollover(now_local, time.hour(), time.minute())
                .map(|dt| dt.with_timezone(&Utc)),
            (None, None) => None,
        }
    };

    let title = if title_parts.is_empty() {
        "Latch".to_string()
    } else {
        title_parts.join(" ")
    };

    ParsedQuickInput {
        title,
        remind_at,
        priority,
        tags,
        recurrence,
    }
}

fn default_today_time(now_local: DateTime<Local>) -> (u32, u32) {
    let hour = now_local.hour();
    if hour < 9 {
        (9, 0)
    } else if hour >= 23 {
        (23, 59)
    } else {
        (hour + 1, 0)
    }
}

fn normalize_token(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            'İ' => out.push('i'),
            'I' => out.push('i'),
            'Ğ' => out.push('ğ'),
            'Ü' => out.push('ü'),
            'Ş' => out.push('ş'),
            'Ö' => out.push('ö'),
            'Ç' => out.push('ç'),
            other => {
                for lower in other.to_lowercase() {
                    out.push(lower);
                }
            }
        }
    }
    out
}

fn normalize_tag(input: &str) -> String {
    let has_turkish_or_non_ascii = input.chars().any(|ch| !ch.is_ascii());
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            'İ' => out.push('i'),
            'I' => {
                if has_turkish_or_non_ascii {
                    out.push('ı');
                } else {
                    out.push('i');
                }
            }
            'Ğ' => out.push('ğ'),
            'Ü' => out.push('ü'),
            'Ş' => out.push('ş'),
            'Ö' => out.push('ö'),
            'Ç' => out.push('ç'),
            other => {
                for lower in other.to_lowercase() {
                    out.push(lower);
                }
            }
        }
    }
    out
}

fn parse_priority(token: &str) -> Option<Priority> {
    match token {
        "!1" | "!high" | "!urgent" | "!yüksek" | "!yuksek" => Some(Priority::High),
        "!2" | "!med" | "!medium" | "!orta" => Some(Priority::Medium),
        "!3" | "!low" | "!düşük" | "!dusuk" => Some(Priority::Low),
        _ => None,
    }
}

fn parse_recurrence(token: &str) -> Option<Recurrence> {
    match token {
        "@daily" | "@günlük" | "@gunluk" => Some(Recurrence::Daily),
        "@weekly" | "@haftalık" | "@haftalik" => Some(Recurrence::Weekly),
        "@weekdays" | "@haftaiçi" | "@haftaici" => Some(Recurrence::Weekdays),
        "@monthly" | "@aylık" | "@aylik" => Some(Recurrence::Monthly),
        _ => None,
    }
}

fn parse_relative_offset(token: &str, now_local: DateTime<Local>) -> Option<DateTime<Local>> {
    let rest = token.strip_prefix('+')?;
    let digit_len = rest.bytes().take_while(|b| b.is_ascii_digit()).count();
    if digit_len == 0 || digit_len == rest.len() {
        return None;
    }
    let amount: i64 = rest[..digit_len].parse().ok()?;
    if amount <= 0 {
        return None;
    }
    let unit = &rest[digit_len..];
    let delta = match unit {
        "m" | "min" | "dk" | "dakika" => Duration::try_minutes(amount)?,
        "h" | "hr" | "s" | "sa" | "saat" => Duration::try_hours(amount)?,
        "d" | "days" | "g" | "gün" | "gun" => Duration::try_days(amount)?,
        _ => return None,
    };
    now_local.checked_add_signed(delta)
}

fn parse_time_token(token: &str, allow_ambiguous_dot: bool) -> Option<(u32, u32)> {
    if let Some(hm) = parse_hh_mm(token) {
        return Some(hm);
    }
    parse_dot_time(token, allow_ambiguous_dot)
}

fn parse_hh_mm(token: &str) -> Option<(u32, u32)> {
    let (h_str, m_str) = token.split_once(':')?;
    if h_str.is_empty() || h_str.len() > 2 || m_str.len() != 2 {
        return None;
    }
    if !h_str.bytes().all(|b| b.is_ascii_digit()) || !m_str.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let hour: u32 = h_str.parse().ok()?;
    let minute: u32 = m_str.parse().ok()?;
    if hour <= 23 && minute <= 59 {
        Some((hour, minute))
    } else {
        None
    }
}

fn parse_dot_time(token: &str, allow_ambiguous_dot: bool) -> Option<(u32, u32)> {
    let (h_str, m_str) = token.split_once('.')?;
    if m_str.contains('.') {
        return None;
    }
    if h_str.is_empty() || h_str.len() > 2 || m_str.len() != 2 {
        return None;
    }
    if !h_str.bytes().all(|b| b.is_ascii_digit()) || !m_str.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let hour: u32 = h_str.parse().ok()?;
    let minute: u32 = m_str.parse().ok()?;
    if hour <= 23 && minute <= 59 && (minute > 12 || allow_ambiguous_dot) {
        Some((hour, minute))
    } else {
        None
    }
}

fn parse_explicit_date(token: &str, default_year: i32) -> Option<(NaiveDate, bool)> {
    if token.contains('-') {
        let parts: Vec<&str> = token.split('-').collect();
        if parts.len() == 3
            && parts[0].len() == 4
            && parts[1].len() == 2
            && parts[2].len() == 2
            && parts.iter().all(|p| p.bytes().all(|b| b.is_ascii_digit()))
        {
            let year: i32 = parts[0].parse().ok()?;
            let month: u32 = parts[1].parse().ok()?;
            let day: u32 = parts[2].parse().ok()?;
            let date = NaiveDate::from_ymd_opt(year, month, day)?;
            return Some((date, true));
        }
        return None;
    }

    if token.contains('.') {
        let parts: Vec<&str> = token.split('.').collect();
        if parts.len() == 2
            && (1..=2).contains(&parts[0].len())
            && (1..=2).contains(&parts[1].len())
            && parts.iter().all(|p| p.bytes().all(|b| b.is_ascii_digit()))
        {
            let day: u32 = parts[0].parse().ok()?;
            let month: u32 = parts[1].parse().ok()?;
            let date = NaiveDate::from_ymd_opt(default_year, month, day)?;
            return Some((date, false));
        }
        if parts.len() == 3
            && (1..=2).contains(&parts[0].len())
            && (1..=2).contains(&parts[1].len())
            && parts[2].len() == 4
            && parts.iter().all(|p| p.bytes().all(|b| b.is_ascii_digit()))
        {
            let day: u32 = parts[0].parse().ok()?;
            let month: u32 = parts[1].parse().ok()?;
            let year: i32 = parts[2].parse().ok()?;
            let date = NaiveDate::from_ymd_opt(year, month, day)?;
            return Some((date, true));
        }
    }

    None
}

fn resolve_today_or_rollover(
    now_local: DateTime<Local>,
    hour: u32,
    minute: u32,
) -> Option<DateTime<Local>> {
    let today = now_local.date_naive();
    let candidate = resolve_local_datetime(today, hour, minute)?;
    if candidate <= now_local {
        resolve_local_datetime(today + Duration::days(1), hour, minute)
    } else {
        Some(candidate)
    }
}

fn resolve_local_datetime(date: NaiveDate, hour: u32, minute: u32) -> Option<DateTime<Local>> {
    let naive = date.and_hms_opt(hour, minute, 0)?;
    match Local.from_local_datetime(&naive) {
        chrono::LocalResult::Single(dt) => Some(dt),
        chrono::LocalResult::Ambiguous(earliest, _) => Some(earliest),
        chrono::LocalResult::None => Local
            .from_local_datetime(&(naive + Duration::hours(1)))
            .earliest(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_local(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> DateTime<Local> {
        let date = NaiveDate::from_ymd_opt(year, month, day).unwrap();
        resolve_local_datetime(date, hour, minute).unwrap()
    }

    #[test]
    fn parses_english_full_phrase() {
        let now = base_local(2026, 6, 10, 10, 0);
        let parsed =
            parse_quick_input_with_base("tomorrow 14:30 deploy !high #work @weekdays", now);
        assert_eq!(parsed.title, "deploy");
        assert_eq!(parsed.priority, Priority::High);
        assert_eq!(parsed.tags, vec!["work"]);
        assert_eq!(parsed.recurrence, Recurrence::Weekdays);
        let expected = base_local(2026, 6, 11, 14, 30).with_timezone(&Utc);
        assert_eq!(parsed.remind_at, Some(expected));
    }

    #[test]
    fn parses_turkish_unicode_phrase() {
        let now = base_local(2026, 6, 10, 10, 0);
        let parsed = parse_quick_input_with_base("yarın 14:30 kargo !1 #iş @haftalık", now);
        assert_eq!(parsed.title, "kargo");
        assert_eq!(parsed.priority, Priority::High);
        assert_eq!(parsed.tags, vec!["iş"]);
        assert_eq!(parsed.recurrence, Recurrence::Weekly);
        let expected = base_local(2026, 6, 11, 14, 30).with_timezone(&Utc);
        assert_eq!(parsed.remind_at, Some(expected));
    }

    #[test]
    fn parses_turkish_ascii_equivalents() {
        let now = base_local(2026, 6, 10, 10, 0);
        let parsed = parse_quick_input_with_base("yarin 08:15 fatura !yuksek #ev @gunluk", now);
        assert_eq!(parsed.title, "fatura");
        assert_eq!(parsed.priority, Priority::High);
        assert_eq!(parsed.tags, vec!["ev"]);
        assert_eq!(parsed.recurrence, Recurrence::Daily);
        let expected = base_local(2026, 6, 11, 8, 15).with_timezone(&Utc);
        assert_eq!(parsed.remind_at, Some(expected));
    }

    #[test]
    fn parses_turkish_priority_and_recurrence_variants() {
        let now = base_local(2026, 6, 10, 10, 0);
        let low = parse_quick_input_with_base("kitap oku !düşük @haftaiçi", now);
        assert_eq!(low.title, "kitap oku");
        assert_eq!(low.priority, Priority::Low);
        assert_eq!(low.recurrence, Recurrence::Weekdays);

        let med = parse_quick_input_with_base("kira öde !orta @aylık", now);
        assert_eq!(med.title, "kira öde");
        assert_eq!(med.priority, Priority::Medium);
        assert_eq!(med.recurrence, Recurrence::Monthly);
    }

    #[test]
    fn parses_relative_minutes_en_and_tr() {
        let now = base_local(2026, 6, 10, 10, 0);
        let en = parse_quick_input_with_base("+15m check oven", now);
        assert_eq!(en.title, "check oven");
        assert_eq!(
            en.remind_at,
            Some((now + Duration::minutes(15)).with_timezone(&Utc))
        );

        let tr = parse_quick_input_with_base("+20dk çay demle", now);
        assert_eq!(tr.title, "çay demle");
        assert_eq!(
            tr.remind_at,
            Some((now + Duration::minutes(20)).with_timezone(&Utc))
        );
    }

    #[test]
    fn parses_relative_hours_and_days() {
        let now = base_local(2026, 6, 10, 10, 0);
        let hours = parse_quick_input_with_base("+2saat toplantı", now);
        assert_eq!(hours.title, "toplantı");
        assert_eq!(
            hours.remind_at,
            Some((now + Duration::hours(2)).with_timezone(&Utc))
        );

        let days = parse_quick_input_with_base("+3gün paket takip", now);
        assert_eq!(days.title, "paket takip");
        assert_eq!(
            days.remind_at,
            Some((now + Duration::days(3)).with_timezone(&Utc))
        );
    }

    #[test]
    fn standalone_time_rolls_over_when_past() {
        let now = base_local(2026, 6, 10, 15, 0);
        let future = parse_quick_input_with_base("16:45 call dentist", now);
        assert_eq!(future.title, "call dentist");
        assert_eq!(
            future.remind_at,
            Some(base_local(2026, 6, 10, 16, 45).with_timezone(&Utc))
        );

        let past = parse_quick_input_with_base("09:30 morning walk", now);
        assert_eq!(past.title, "morning walk");
        assert_eq!(
            past.remind_at,
            Some(base_local(2026, 6, 11, 9, 30).with_timezone(&Utc))
        );
    }

    #[test]
    fn today_and_bugun_rollover_when_past() {
        let now = base_local(2026, 6, 10, 18, 0);
        let tr = parse_quick_input_with_base("bugün 17:00 raporu gönder", now);
        assert_eq!(tr.title, "raporu gönder");
        assert_eq!(
            tr.remind_at,
            Some(base_local(2026, 6, 11, 17, 0).with_timezone(&Utc))
        );

        let en = parse_quick_input_with_base("today 19:30 stretch", now);
        assert_eq!(en.title, "stretch");
        assert_eq!(
            en.remind_at,
            Some(base_local(2026, 6, 10, 19, 30).with_timezone(&Utc))
        );
    }

    #[test]
    fn tomorrow_without_time_defaults_to_nine_am() {
        let now = base_local(2026, 6, 10, 18, 0);
        let parsed = parse_quick_input_with_base("yarın dişçi randevusu", now);
        assert_eq!(parsed.title, "dişçi randevusu");
        let dt = parsed.remind_at.unwrap().with_timezone(&Local);
        assert_eq!(
            dt.date_naive(),
            NaiveDate::from_ymd_opt(2026, 6, 11).unwrap()
        );
        assert_eq!(dt.hour(), 9);
        assert_eq!(dt.minute(), 0);
    }

    #[test]
    fn explicit_dates_and_year_rollover() {
        let now = base_local(2026, 6, 10, 10, 0);

        let past_dm = parse_quick_input_with_base("15.03 vergi beyannamesi", now);
        assert_eq!(past_dm.title, "vergi beyannamesi");
        assert_eq!(
            past_dm.remind_at,
            Some(base_local(2027, 3, 15, 9, 0).with_timezone(&Utc))
        );

        let full_dmy = parse_quick_input_with_base("25.12.2026 11:15 year end review", now);
        assert_eq!(full_dmy.title, "year end review");
        assert_eq!(
            full_dmy.remind_at,
            Some(base_local(2026, 12, 25, 11, 15).with_timezone(&Utc))
        );

        let iso = parse_quick_input_with_base("2026-08-01 20:00 flight check-in", now);
        assert_eq!(iso.title, "flight check-in");
        assert_eq!(
            iso.remind_at,
            Some(base_local(2026, 8, 1, 20, 0).with_timezone(&Utc))
        );
    }

    #[test]
    fn plain_dateless_todo_and_empty_title_fallback() {
        let now = base_local(2026, 6, 10, 10, 0);
        let plain = parse_quick_input_with_base("  Read   paper   notes  ", now);
        assert_eq!(plain.title, "Read paper notes");
        assert!(plain.remind_at.is_none());
        assert_eq!(plain.priority, Priority::Medium);
        assert!(plain.tags.is_empty());
        assert_eq!(plain.recurrence, Recurrence::None);

        let empty = parse_quick_input_with_base("+10m !1 #Work #work", now);
        assert_eq!(empty.title, "Latch");
        assert_eq!(empty.priority, Priority::High);
        assert_eq!(empty.tags, vec!["work"]);
        assert!(empty.remind_at.is_some());
    }

    #[test]
    fn combines_non_adjacent_date_and_trailing_time() {
        let now = base_local(2026, 6, 10, 10, 0);

        let tr = parse_quick_input_with_base("yarın doktor 14:30", now);
        assert_eq!(tr.title, "doktor");
        assert_eq!(
            tr.remind_at,
            Some(base_local(2026, 6, 11, 14, 30).with_timezone(&Utc))
        );

        let en = parse_quick_input_with_base("tomorrow call doctor 14:30", now);
        assert_eq!(en.title, "call doctor");
        assert_eq!(
            en.remind_at,
            Some(base_local(2026, 6, 11, 14, 30).with_timezone(&Utc))
        );

        let explicit = parse_quick_input_with_base("25.12 yemek 19:00", now);
        assert_eq!(explicit.title, "yemek");
        assert_eq!(
            explicit.remind_at,
            Some(base_local(2026, 12, 25, 19, 0).with_timezone(&Utc))
        );
    }

    #[test]
    fn parses_standalone_today_and_bugun() {
        let midday = base_local(2026, 6, 10, 10, 15);
        let tr = parse_quick_input_with_base("bugün ilaç al", midday);
        assert_eq!(tr.title, "ilaç al");
        assert_eq!(
            tr.remind_at,
            Some(base_local(2026, 6, 10, 11, 0).with_timezone(&Utc))
        );

        let early = base_local(2026, 6, 10, 7, 20);
        let en = parse_quick_input_with_base("today review notes", early);
        assert_eq!(en.title, "review notes");
        assert_eq!(
            en.remind_at,
            Some(base_local(2026, 6, 10, 9, 0).with_timezone(&Utc))
        );

        let late = base_local(2026, 6, 10, 23, 15);
        let late_tr = parse_quick_input_with_base("bugun su iç", late);
        assert_eq!(late_tr.title, "su iç");
        assert_eq!(
            late_tr.remind_at,
            Some(base_local(2026, 6, 10, 23, 59).with_timezone(&Utc))
        );
    }

    #[test]
    fn parses_turkish_dot_times_without_breaking_dates() {
        let now = base_local(2026, 6, 10, 8, 0);

        let tomorrow_dot = parse_quick_input_with_base("yarın 14.30 kontrol", now);
        assert_eq!(tomorrow_dot.title, "kontrol");
        assert_eq!(
            tomorrow_dot.remind_at,
            Some(base_local(2026, 6, 11, 14, 30).with_timezone(&Utc))
        );

        let saat_dot = parse_quick_input_with_base("saat 09.05 tansiyon", now);
        assert_eq!(saat_dot.title, "tansiyon");
        assert_eq!(
            saat_dot.remind_at,
            Some(base_local(2026, 6, 10, 9, 5).with_timezone(&Utc))
        );

        let bugun_dot = parse_quick_input_with_base("bugün 10.00 toplantı", now);
        assert_eq!(bugun_dot.title, "toplantı");
        assert_eq!(
            bugun_dot.remind_at,
            Some(base_local(2026, 6, 10, 10, 0).with_timezone(&Utc))
        );
    }

    #[test]
    fn preserves_turkish_uppercase_i_in_tags_and_matches_ascii_keywords() {
        let now = base_local(2026, 6, 10, 10, 0);
        let parsed =
            parse_quick_input_with_base("ilaç al #SAĞLIK #ALIŞVERİŞ !HIGH", now);
        assert_eq!(parsed.title, "ilaç al");
        assert_eq!(parsed.priority, Priority::High);
        assert_eq!(parsed.tags, vec!["sağlık", "alışveriş"]);
    }

    #[test]
    fn relative_offset_overflow_does_not_panic() {
        let now = base_local(2026, 6, 10, 10, 0);
        let parsed = parse_quick_input_with_base("+9999999999999d overflow test", now);
        assert!(parsed.remind_at.is_none());
        assert_eq!(parsed.title, "+9999999999999d overflow test");
    }
}
