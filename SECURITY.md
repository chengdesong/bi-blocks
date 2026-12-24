# Security Policy

## Local-First Privacy Architecture

BI Blocks is designed so your spreadsheet data stays on your machine:

- **Zero backend / zero telemetry**: Both the Web Playground and Desktop App process Excel, CSV, `.pbip`, `.pbit`, and `.pbix` files locally in memory.
- **BYOK AI Copilot**: AI features are strictly optional. When enabled, only sanitized schema metadata (table/column names, types, measure definitions) is sent to the provider endpoint you configure — raw spreadsheet rows are never uploaded.
- **G1 Static Security Gates**: Generated PBIP bundles are automatically checked for personal absolute paths (`G-SEC-01`), plaintext credentials (`G-SEC-02`), unsafe HTML tags (`G-HTML-02`), non-allowlisted external URLs (`G-HTML-03`), and uncertified HTML custom visuals (`G-HTML-01`).

## Reporting a Vulnerability

If you discover a security vulnerability (for example, script injection in HTML/SVG template harvesting, path leakage, or unsafe credential handling):

1. **Please do not open a public GitHub issue** with exploit details or sensitive samples.
2. Report privately via [GitHub Security Advisories](https://github.com/ryangucheng2022-sudo/bi-blocks/security/advisories/new).
3. Include a minimal sanitized reproduction (no real business data or credentials), the affected version/commit, and the expected vs actual behavior.

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `2.0.x` | Yes |
| `< 2.0.0` | No (please upgrade) |
