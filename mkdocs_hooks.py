"""MkDocs hooks for docs.novomcp.com.

A page that is also published on novomcp.com names that copy as the main one:

    ---
    canonical: https://novomcp.com/news/<slug>
    ---

Search engines then index one copy instead of reporting a duplicate.
"""


def on_template_context(context, template_name, config):
    # A sitemap lists main versions only.
    if template_name == "sitemap.xml":
        context["pages"] = [
            f for f in context["pages"] if not (f.page and f.page.meta.get("canonical"))
        ]
    return context


def on_page_context(context, page, config, nav):
    if page.meta.get("canonical"):
        page.canonical_url = page.meta["canonical"]
    return context
