use std::time::Duration;

use reqwest::StatusCode;
use semver::Version;
use serde::Deserialize;

use crate::models::UpdateCheckResult;

pub const DEFAULT_GITHUB_REPO: &str = "ismimberkay/latch";

const GITHUB_API_BASE: &str = "https://api.github.com/repos";
const GITHUB_RELEASE_URL_PREFIX: &str = "https://github.com/";
const REQUEST_TIMEOUT_SECS: u64 = 8;
const MAX_UPDATE_RESPONSE_BYTES: usize = 512 * 1024;

pub fn is_valid_github_repo(repo: &str) -> bool {
    let trimmed = repo.trim();
    let Some((owner, name)) = trimmed.split_once('/') else {
        return false;
    };
    if name.contains('/') {
        return false;
    }
    let valid_segment = |seg: &str| {
        !seg.is_empty()
            && seg.len() <= 100
            && seg != "."
            && seg != ".."
            && !seg.contains("..")
            && seg
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    };
    valid_segment(owner) && valid_segment(name)
}

fn is_valid_release_segment(seg: &str) -> bool {
    !seg.is_empty()
        && seg.len() <= 200
        && seg != "."
        && seg != ".."
        && !seg.contains("..")
        && seg
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'+'))
}

fn is_valid_release_tag_segment(seg: &str) -> bool {
    if seg.is_empty() || seg.len() > 200 || seg == "." || seg == ".." || seg.contains("..") {
        return false;
    }
    let bytes = seg.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'%' {
            if i + 2 < bytes.len() && bytes[i + 1] == b'2' && matches!(bytes[i + 2], b'B' | b'b') {
                i += 3;
                continue;
            }
            return false;
        }
        if b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'+') {
            i += 1;
        } else {
            return false;
        }
    }
    true
}

pub fn sanitize_release_url_for_repo(url: Option<String>, repo: &str) -> Option<String> {
    let scoped_repo = if is_valid_github_repo(repo) {
        repo.trim()
    } else {
        DEFAULT_GITHUB_REPO
    };
    let expected_prefix = format!("{GITHUB_RELEASE_URL_PREFIX}{scoped_repo}/releases/");

    url.and_then(|raw| {
        let trimmed = raw.trim();
        if trimmed.len() <= expected_prefix.len()
            || trimmed.chars().any(|c| c.is_whitespace() || c.is_control())
            || trimmed.contains("..")
            || trimmed.contains('\\')
            || trimmed.contains('@')
        {
            return None;
        }
        if !trimmed.starts_with(GITHUB_RELEASE_URL_PREFIX) {
            return None;
        }
        let prefix_matches = trimmed
            .get(..expected_prefix.len())
            .map(|p| p.eq_ignore_ascii_case(&expected_prefix))
            .unwrap_or(false);
        if !prefix_matches {
            return None;
        }
        let suffix = &trimmed[expected_prefix.len()..];
        let valid_suffix = if suffix == "latest" {
            true
        } else if let Some(tag) = suffix.strip_prefix("tag/") {
            is_valid_release_tag_segment(tag)
        } else if let Some(rest) = suffix.strip_prefix("download/") {
            if let Some((tag, asset)) = rest.split_once('/') {
                !asset.contains('/')
                    && is_valid_release_tag_segment(tag)
                    && is_valid_release_segment(asset)
            } else {
                false
            }
        } else {
            false
        };
        if valid_suffix {
            Some(trimmed.to_string())
        } else {
            None
        }
    })
}

pub fn sanitize_release_url(url: Option<String>) -> Option<String> {
    sanitize_release_url_for_repo(url, DEFAULT_GITHUB_REPO)
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    #[serde(default)]
    html_url: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
}

pub fn parse_semver(raw: &str) -> Option<Version> {
    let trimmed = raw.trim();
    let normalized = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    Version::parse(normalized).ok()
}

pub fn is_newer_version(current: &str, latest: &str) -> Option<bool> {
    let current_ver = parse_semver(current)?;
    let latest_ver = parse_semver(latest)?;
    if current_ver.pre.is_empty() && !latest_ver.pre.is_empty() {
        return Some(false);
    }
    Some(latest_ver.cmp_precedence(&current_ver).is_gt())
}

pub fn resolve_github_repo(repo: Option<&str>) -> String {
    if let Some(explicit) = repo {
        let trimmed = explicit.trim();
        if is_valid_github_repo(trimmed) {
            return trimmed.to_string();
        }
    }

    #[cfg(debug_assertions)]
    if let Ok(env_repo) = std::env::var("LATCH_GITHUB_REPO") {
        let trimmed = env_repo.trim();
        if is_valid_github_repo(trimmed) {
            return trimmed.to_string();
        }
    }

    DEFAULT_GITHUB_REPO.to_string()
}

fn error_result(current_version: &str, message: impl Into<String>) -> UpdateCheckResult {
    UpdateCheckResult {
        status: "error".to_string(),
        current_version: current_version.to_string(),
        latest_version: None,
        release_url: None,
        published_at: None,
        message: Some(message.into()),
    }
}

fn no_release_result(current_version: &str) -> UpdateCheckResult {
    UpdateCheckResult {
        status: "no_release".to_string(),
        current_version: current_version.to_string(),
        latest_version: None,
        release_url: None,
        published_at: None,
        message: Some("No published release found yet.".to_string()),
    }
}

fn map_error_status(current_version: &str, status: StatusCode) -> UpdateCheckResult {
    if status == StatusCode::NOT_FOUND {
        return no_release_result(current_version);
    }
    if matches!(status, StatusCode::FORBIDDEN | StatusCode::TOO_MANY_REQUESTS) {
        return error_result(
            current_version,
            "GitHub API rate limit reached. Please try again later.",
        );
    }
    error_result(
        current_version,
        format!("Update check failed (HTTP {}).", status.as_u16()),
    )
}

pub fn evaluate_release_json(current_version: &str, payload: &str) -> UpdateCheckResult {
    evaluate_release_json_for_repo(current_version, payload, DEFAULT_GITHUB_REPO)
}

pub fn evaluate_release_json_for_repo(
    current_version: &str,
    payload: &str,
    repo: &str,
) -> UpdateCheckResult {
    let Ok(release) = serde_json::from_str::<GitHubRelease>(payload) else {
        return error_result(current_version, "Could not parse update information.");
    };

    if release.draft {
        return no_release_result(current_version);
    }

    let Some(latest_ver) = parse_semver(&release.tag_name) else {
        return error_result(current_version, "Could not parse release version.");
    };

    let published_at = release.published_at.and_then(|value| {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    });

    let release_url = sanitize_release_url_for_repo(release.html_url, repo);

    let update_available = parse_semver(current_version)
        .map(|current_ver| {
            if current_ver.pre.is_empty() && (release.prerelease || !latest_ver.pre.is_empty()) {
                false
            } else {
                latest_ver.cmp_precedence(&current_ver).is_gt()
            }
        })
        .unwrap_or(false);

    if update_available {
        UpdateCheckResult {
            status: "update_available".to_string(),
            current_version: current_version.to_string(),
            latest_version: Some(latest_ver.to_string()),
            release_url,
            published_at,
            message: Some(format!("Version v{latest_ver} is available.")),
        }
    } else {
        UpdateCheckResult {
            status: "up_to_date".to_string(),
            current_version: current_version.to_string(),
            latest_version: Some(latest_ver.to_string()),
            release_url,
            published_at,
            message: Some("You are up to date.".to_string()),
        }
    }
}

pub fn build_update_http_client() -> Result<reqwest::Client, reqwest::Error> {
    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            attempt.error("too many redirects")
        } else if attempt.url().scheme() == "https"
            && attempt.url().host_str() == Some("api.github.com")
        {
            attempt.follow()
        } else {
            attempt.error("disallowed redirect target")
        }
    });

    reqwest::Client::builder()
        .https_only(true)
        .redirect(redirect_policy)
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
}

pub async fn check_for_updates(current_version: &str, repo: Option<&str>) -> UpdateCheckResult {
    let Ok(client) = build_update_http_client() else {
        return error_result(current_version, "Could not initialize update client.");
    };

    check_for_updates_with_client(&client, current_version, repo).await
}

pub async fn check_for_updates_with_client(
    client: &reqwest::Client,
    current_version: &str,
    repo: Option<&str>,
) -> UpdateCheckResult {
    let resolved_repo = resolve_github_repo(repo);
    let url = format!("{GITHUB_API_BASE}/{resolved_repo}/releases/latest");
    let user_agent = format!("Latch/{current_version}");

    let mut response = match client
        .get(&url)
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .header("User-Agent", user_agent)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        Ok(resp) => resp,
        Err(_) => {
            return error_result(
                current_version,
                "Could not reach GitHub. Check your internet connection.",
            );
        }
    };

    if !response.status().is_success() {
        return map_error_status(current_version, response.status());
    }

    if response
        .content_length()
        .map(|len| len > MAX_UPDATE_RESPONSE_BYTES as u64)
        .unwrap_or(false)
    {
        return error_result(
            current_version,
            "Update response exceeded the safety size limit.",
        );
    }

    let mut body_bytes = Vec::new();
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) => {
                if body_bytes.len().saturating_add(chunk.len()) > MAX_UPDATE_RESPONSE_BYTES {
                    return error_result(
                        current_version,
                        "Update response exceeded the safety size limit.",
                    );
                }
                body_bytes.extend_from_slice(&chunk);
            }
            Ok(None) => break,
            Err(_) => {
                return error_result(current_version, "Could not read update response.");
            }
        }
    }

    match String::from_utf8(body_bytes) {
        Ok(body) => evaluate_release_json_for_repo(current_version, &body, &resolved_repo),
        Err(_) => error_result(current_version, "Could not read update response."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_handles_stable_and_prerelease_versions() {
        assert_eq!(is_newer_version("1.0.1", "v1.0.2"), Some(true));
        assert_eq!(is_newer_version("1.0.1", "v1.1.0"), Some(true));
        assert_eq!(is_newer_version("1.0.1", "v1.0.1"), Some(false));
        assert_eq!(is_newer_version("1.0.2", "v1.0.1"), Some(false));
        assert_eq!(is_newer_version("1.1.0-beta.1", "v1.1.0"), Some(true));
        assert_eq!(is_newer_version("1.1.0", "v1.1.0-rc.1"), Some(false));
        assert_eq!(is_newer_version("1.0.1", "v1.1.0-beta.1"), Some(false));
        assert_eq!(
            is_newer_version("1.1.0-alpha.1", "v1.1.0-beta.1"),
            Some(true)
        );
        assert_eq!(is_newer_version("1.0.1", "v1.0.1+20261229"), Some(false));
        assert_eq!(
            is_newer_version("1.0.1+20261228", "v1.0.1+20261229"),
            Some(false)
        );
        assert_eq!(is_newer_version("1.0.1", "v1.0.2+20261229"), Some(true));
        assert_eq!(is_newer_version("1.0.1", "not-a-version"), None);
    }

    #[test]
    fn evaluate_release_json_detects_update_available() {
        let json = r#"{
            "tag_name": "v1.1.0",
            "html_url": "https://github.com/ismimberkay/latch/releases/tag/v1.1.0",
            "published_at": "  2026-12-29T12:00:00Z  ",
            "draft": false
        }"#;

        let result = evaluate_release_json("1.0.1", json);
        assert_eq!(result.status, "update_available");
        assert_eq!(result.current_version, "1.0.1");
        assert_eq!(result.latest_version.as_deref(), Some("1.1.0"));
        assert_eq!(
            result.release_url.as_deref(),
            Some("https://github.com/ismimberkay/latch/releases/tag/v1.1.0")
        );
        assert_eq!(
            result.published_at.as_deref(),
            Some("2026-12-29T12:00:00Z")
        );
        assert!(result.message.is_some());
    }

    #[test]
    fn evaluate_release_json_handles_up_to_date_and_older_remote() {
        let same_json = r#"{
            "tag_name": "v1.0.1",
            "html_url": "https://github.com/ismimberkay/latch/releases/tag/v1.0.1",
            "published_at": "   "
        }"#;
        let same = evaluate_release_json("1.0.1", same_json);
        assert_eq!(same.status, "up_to_date");
        assert_eq!(same.latest_version.as_deref(), Some("1.0.1"));
        assert_eq!(same.published_at, None);

        let older_json = r#"{
            "tag_name": "v1.0.0",
            "html_url": "https://github.com/ismimberkay/latch/releases/tag/v1.0.0"
        }"#;
        let older = evaluate_release_json("1.0.1", older_json);
        assert_eq!(older.status, "up_to_date");
        assert_eq!(older.latest_version.as_deref(), Some("1.0.0"));
    }

    #[test]
    fn evaluate_release_json_suppresses_prerelease_for_stable_and_handles_build_metadata() {
        let prerelease_flag = r#"{
            "tag_name": "v1.2.0",
            "html_url": "https://github.com/ismimberkay/latch/releases/tag/v1.2.0",
            "draft": false,
            "prerelease": true
        }"#;
        let stable_res = evaluate_release_json("1.0.1", prerelease_flag);
        assert_eq!(stable_res.status, "up_to_date");

        let pre_tag = r#"{
            "tag_name": "v1.2.0-beta.2",
            "html_url": "https://github.com/ismimberkay/latch/releases/tag/v1.2.0-beta.2",
            "draft": false,
            "prerelease": true
        }"#;
        assert_eq!(evaluate_release_json("1.0.1", pre_tag).status, "up_to_date");
        assert_eq!(
            evaluate_release_json("1.2.0-beta.1", pre_tag).status,
            "update_available"
        );

        let build_meta_same = r#"{
            "tag_name": "v1.0.1+20261229",
            "html_url": "https://github.com/ismimberkay/latch/releases/tag/v1.0.1%2B20261229",
            "draft": false
        }"#;
        let build_res = evaluate_release_json("1.0.1", build_meta_same);
        assert_eq!(build_res.status, "up_to_date");
        assert_eq!(
            build_res.release_url.as_deref(),
            Some("https://github.com/ismimberkay/latch/releases/tag/v1.0.1%2B20261229")
        );
    }

    #[test]
    fn evaluate_release_json_handles_draft_invalid_json_and_bad_tag() {
        let draft = evaluate_release_json("1.0.1", r#"{"tag_name": "v1.2.0", "draft": true}"#);
        assert_eq!(draft.status, "no_release");

        let invalid = evaluate_release_json("1.0.1", "{broken json");
        assert_eq!(invalid.status, "error");
        assert_eq!(invalid.latest_version, None);

        let bad_tag = evaluate_release_json("1.0.1", r#"{"tag_name": "release-latest"}"#);
        assert_eq!(bad_tag.status, "error");
        assert_eq!(bad_tag.latest_version, None);
    }

    #[test]
    fn map_error_status_handles_404_rate_limits_and_server_errors() {
        let not_found = map_error_status("1.0.1", StatusCode::NOT_FOUND);
        assert_eq!(not_found.status, "no_release");

        let forbidden = map_error_status("1.0.1", StatusCode::FORBIDDEN);
        assert_eq!(forbidden.status, "error");
        assert!(forbidden
            .message
            .as_deref()
            .unwrap_or("")
            .to_lowercase()
            .contains("rate limit"));

        let too_many = map_error_status("1.0.1", StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(too_many.status, "error");
        assert!(too_many
            .message
            .as_deref()
            .unwrap_or("")
            .to_lowercase()
            .contains("rate limit"));

        let server_err = map_error_status("1.0.1", StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(server_err.status, "error");
        assert!(server_err.message.as_deref().unwrap_or("").contains("500"));
    }

    #[test]
    fn resolve_github_repo_validates_owner_repo_format() {
        assert_eq!(
            resolve_github_repo(Some("  custom-org/latch  ")),
            "custom-org/latch"
        );
        assert_eq!(
            resolve_github_repo(Some("../evil/repo")),
            DEFAULT_GITHUB_REPO
        );
        assert_eq!(
            resolve_github_repo(Some("owner/repo/extra")),
            DEFAULT_GITHUB_REPO
        );
        assert_eq!(
            resolve_github_repo(Some("owner/repo?foo=1#bar")),
            DEFAULT_GITHUB_REPO
        );
        assert_eq!(resolve_github_repo(Some("only-owner")), DEFAULT_GITHUB_REPO);
        assert_eq!(resolve_github_repo(Some("owner/..")), DEFAULT_GITHUB_REPO);
        assert_eq!(
            resolve_github_repo(Some("valid_Org-1/repo.name_2")),
            "valid_Org-1/repo.name_2"
        );
    }

    #[test]
    fn sanitize_release_url_enforces_latch_repo_allowlist() {
        let bad_cases = [
            "http://github.com/ismimberkay/latch/releases/tag/v1.1.0",
            "https://github.com.evil.example/ismimberkay/latch/releases/tag/v1.1.0",
            "javascript:alert(1)",
            "file:///C:/Windows/System32/calc.exe",
            "https://evil.example/https://github.com/ismimberkay/latch",
            "https://github.com/attacker/latch/releases/tag/v1.1.0",
            "https://github.com/ismimberkay/latch-evil/releases/tag/v1.1.0",
            "https://github.com/ismimberkay/latch/issues/1",
            "https://github.com/ismimberkay/latch/releases/",
            "https://github.com/ismimberkay/latch/releases/%2e%2e/issues",
            "https://github.com/ismimberkay/latch/releases/%2E%2E/issues",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0\x00",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0\x1f",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0?foo=1",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0#frag",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0\"calc",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0'calc",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0%20",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0/extra",
            "https://github.com/ismimberkay/latch/releases/tag/",
            "https://github.com/ismimberkay/latch/releases/latest/",
            "https://github.com/ismimberkay/latch/releases/download/v1.1.0",
            "https://github.com/ismimberkay/latch/releases/download/v1.1.0/a/b",
            "https://github.com/ismimberkay/latch/releases/other/v1.1.0",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0\\evil",
            "https://user@github.com/ismimberkay/latch/releases/tag/v1.1.0",
            "   ",
        ];

        for bad_url in bad_cases {
            assert_eq!(
                sanitize_release_url(Some(bad_url.to_string())),
                None,
                "expected release URL '{bad_url}' to be rejected"
            );
        }

        let good_cases = [
            "https://github.com/ismimberkay/latch/releases/latest",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0-rc.1",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0+20261229",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0%2B20261229",
            "https://github.com/ismimberkay/latch/releases/tag/v1.1.0%2b20261229",
            "https://github.com/ismimberkay/latch/releases/download/v1.1.0+20261229/Latch_1.1.0+20261229_x64-setup.exe",
            "https://github.com/ismimberkay/latch/releases/download/v1.1.0/Latch_1.1.0_x64-setup.exe",
        ];

        for good_url in good_cases {
            assert_eq!(
                sanitize_release_url(Some(good_url.to_string())).as_deref(),
                Some(good_url),
                "expected release URL '{good_url}' to be accepted"
            );
        }

        assert_eq!(
            sanitize_release_url(Some(
                "  https://github.com/ismimberkay/latch/releases/tag/v1.1.0  ".to_string()
            ))
            .as_deref(),
            Some("https://github.com/ismimberkay/latch/releases/tag/v1.1.0")
        );
    }
}
