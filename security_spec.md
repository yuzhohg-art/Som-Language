# SOM LANGUAGE Firestore Security Specification

## 1. Data Invariants
1. Only the designated verified Super Admin (`akai905149657@gmail.com` with `email_verified == true`) can create, edit, publish, or delete courses, chapters, lessons, categories, exams, uploaded videos, global announcements, or site settings.
2. Any user account created via Google Sign-In automatically becomes a `'student'` (`role == 'student'`), and students can never promote themselves (`role` is immutable on self-update).
3. User PII (`email`) in `/users/{userId}` is strictly isolated: readable only by the document owner or Super Admin; `list` on `/users` is restricted to Super Admin only.
4. Enrollments, exam submissions, certificates, AI Tutor logs, and community posts enforce `userId == request.auth.uid` / `authorId == request.auth.uid` on creation and verify parent document existence (`courses`, `exams`, `community_posts`).
5. Students cannot modify their own `scorePercent`, `passed`, or `status` on `exam_submissions` after submission; only Super Admin can update exam submissions for manual written grading.
6. Public certificate verification supports single-document `get` by exact Certificate ID without exposing a blanket public `list` of all student certificates.
7. All `create` and `update` operations enforce strict key allowlisting (`keys().hasAll` + `keys().hasOnly` / `affectedKeys().hasOnly`), explicit type and `.size()` bounds on every string and array, `isValidId()` path validation, and server timestamp integrity (`request.time`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Privilege Escalation on Registration**: Student creates `/users/{uid}` with `role: "admin"` -> DENIED.
2. **Self-Promotion Update**: Student updates `/users/{uid}` changing `role: "admin"` -> DENIED.
3. **Email Spoofing**: Unverified token (`email_verified: false`) claiming `email: "akai905149657@gmail.com"` writes to `/courses/{id}` -> DENIED.
4. **Student Creating Course**: Authenticated student writes to `/courses/{id}` -> DENIED.
5. **PII Blanket List**: Authenticated student queries `list /users` to scrape emails -> DENIED.
6. **PII Cross-Read**: Student A reads `/users/{studentB_uid}` -> DENIED.
7. **Shadow Field Injection**: Student creates `/community_posts/{id}` with extra field `isAdminPost: true` -> DENIED.
8. **Score Tampering**: Student updates `/exam_submissions/{id}` setting `scorePercent: 100, passed: true` -> DENIED.
9. **ID Poisoning**: Attacker targets `/courses/../../etc/passwd` or 500-char ID -> DENIED by `isValidId`.
10. **Orphaned Enrollment**: Student creates `/enrollments/{id}` for non-existent `courseId: "fake_course"` -> DENIED by `exists()`.
11. **Timestamp Forgery**: Student creates `/community_posts/{id}` with backdated `createdAt` -> DENIED (`createdAt == request.time`).
12. **Analytics Scraping**: Student queries `list /analytics_events` -> DENIED (Super Admin only).
