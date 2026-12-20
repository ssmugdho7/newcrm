# Job applications

The legacy Recruitment module's public application form (`/recruitment/forms/application`) and its candidate list are rebuilt as **Job applicants**.

## The public form

`/forms/job-application` (the old address redirects there; add `?embed=1` to drop the header in an iframe). Anyone can apply without signing in. The form asks for name, email, phone, city, the position, work type, years of experience, start date, education, skills, six yes-or-no questions (work authorization, driver's license, transportation, ladders and roofs, lifting 50 pounds, overtime), a resume and a driver's license photo (PDF, Word, text or a picture, up to 10 MB each), a work reference, an emergency contact, notes, and a typed-name signature with a "this is true" box.

- **Validation:** the API checks every field again. The position, work type and education must be one of the listed choices. The start date can't be in the past.
- **Abuse:** 3 tries a minute per address and 60 applications an hour in all, plus a hidden honeypot field. A bot that fills it is told the application was sent and nothing is kept.
- **Side effects:** administrators and staff with **Manage team and payroll** get an in-app notice and email, and the Telegram chats get a **Job application** alert when that alert is on.

The legacy form also asked about criminal records and offered W-4 and assessment pages. Those are not on the new form: questions about criminal history are restricted in many places, and tax forms belong in payroll once someone is hired. The legacy assessment scores are imported and shown on the applicant.

## Staff screens

**Job applicants** (`/admin/applicants`) is for administrators and staff with **Manage team and payroll** (`hr.manage`). Everyone else gets 403 from the API and the page sends them away. It lists applicants newest first with search (name, phone, email, position) and a status filter: New, Reviewing, Interview, Hired, Not a fit.

An applicant's page shows the contact details, answers, skills, legacy test scores, files (downloaded through `/applicant-file/…`, never public), and the signature date. Staff set the status, a 1–5 rating and team notes. **Delete application** removes the record and its files for good after typing DELETE, for when someone asks to be forgotten.

Files are stored privately under `job-applications/` on the API's local disk.

## Import

`crm:import-legacy --only=applicants` copies `tblrec_candidate`: name, email, phone, address, position, experience, start date, work type, education, skills, the yes-or-no answers that match the new form (work authorization, driver's license, ladders, lifting, overtime), notes, reference, emergency contact, the signature time and address, and the four test scores from `tblrec_candidate_assessments`. The criminal record answer, construction certificate and vehicle go into the team notes. ID numbers, birthday, religion, nationality, passwords and the other profile fields the form never asked for are left behind. Status: new → New, interview stages → Interview, hired → Hired, rejected → Not a fit.

Resumes (`tblfiles` `rec_cadidate_file`) and driver's licenses (`rec_candidate_driver`) are read from the module's upload folder. Copy `modules/recruitment/uploads/` from the old server into the uploads copy as `recruitment/` before running the import; a file that isn't there is listed in the report. Job openings (`tblrec_campaign`), positions and interview schedules are counted as not imported: applicants pick a position on the form, and interviews go on the calendar.
