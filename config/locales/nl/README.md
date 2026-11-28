# Dutch strings waiting for the Dutch interface

Every string added or changed since 2026-11-28 is written in French and in
Dutch at once. The French goes into `config/locales/*.fr.yml` as usual; its
Dutch twin waits here, with the same keys under `nl:`, one file per area,
until the interface speaks Dutch. This folder is outside the paths Rails and
the Vite locale plugin read (`config/locales/*.yml`), so nothing ships yet.
Help articles wait the same way in `app/help/nl/`.
