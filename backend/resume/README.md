# Resume folder

Save your resume here (`.pdf`, `.txt`, `.md`, or portfolio `.json`) while
the backend is running (`pnpm server` from the repo root). The backend notices the change, reads the resume,
and every open page of the site rebuilds itself on screen.

Saving the same file again does nothing: unchanged resumes are skipped.
Files in this folder are not committed to git.
