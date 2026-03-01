=== Sehmat Interactive Experiences ===
Contributors: sehmat
Tags: interactive, quiz, game, gamification, engagement, conversion
Requires at least: 5.8
Tested up to: 6.7
Stable tag: 1.0.0
Requires PHP: 7.4
License: MIT
License URI: https://opensource.org/licenses/MIT

Embed interactive games, quizzes, and simulations on your WordPress site to boost engagement and conversions.

== Description ==

Sehmat lets you embed interactive experiences on your website with a single shortcode. Experiences run in a secure iframe and automatically track engagement, completion, and conversions.

**Features:**
* Simple `[sehmat]` shortcode
* Multiple display modes: inline, modal, widget, or custom position
* Automatic engagement analytics
* Secure iframe isolation (your site is never affected)
* Lightweight — the loader is under 10KB

== Installation ==

1. Upload the `sehmat` folder to `/wp-content/plugins/`
2. Activate the plugin through the Plugins menu
3. Go to **Settings → Sehmat** and enter your API key
4. Use `[sehmat id="your-experience-id"]` in any post or page

== Frequently Asked Questions ==

= Where do I get an API key? =
Contact the Sehmat team at hello@sehmat.io or visit dashboard.sehmat.io.

= Is this secure? =
Yes. Experiences run in sandboxed iframes — they cannot affect your website's functionality, styles, or performance. If an experience fails to load, it silently hides itself.

= What display modes are available? =
* **Inline** (default): Embeds where the shortcode is placed
* **Modal**: `[sehmat id="quiz" position="modal"]` — centered popup overlay
* **Widget**: `[sehmat id="quiz" position="bottom-right"]` — fixed corner widget
* **Custom**: `[sehmat id="quiz" position="after:#hero"]` — relative to any CSS selector

== Changelog ==

= 1.0.0 =
* Initial release
* Shortcode support
* Admin settings page
