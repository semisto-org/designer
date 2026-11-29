# Dutch help articles

Each French guide `app/help/<slug>.md` has its Dutch twin here, under the same
file name: a page in Dutch reads it (`HelpArticle.localized`), and falls back
to the French guide while a twin is missing. A twin translates `title`,
`summary` and the body, and keeps the French `category` (the grouping key,
shown through `help.categories.*`), `order`, slugs, `action:panel/…` buttons
and captures; `test/models/help_article_dutch_test.rb` checks all of this.
`glossary.yml`, `seasons.yml` and `synonyms.yml` have their Dutch twins here too.
Every new or changed guide is written in both languages in the same commit.
