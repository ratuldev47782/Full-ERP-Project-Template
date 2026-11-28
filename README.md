# HKD ERP — Authentication foundation

Minimal login/registration foundation for the ERP.

- `frontend/` — Next.js App Router, JavaScript, Tailwind CSS
- `backend/` — Express, MongoDB, Mongoose

## Authentication (no JWT, no tokens, no sessions, no cookies)

1. Login (or registration) returns the user object from the API.
2. The frontend saves it in `localStorage` under `erp_user`.
3. `AppShell` (wrapper of every protected page) reads `localStorage`:
   no user → redirect to `/login`; user → render the page.
4. `/login` does the opposite: a stored user → redirect to `/`.
5. Sign out removes `erp_user` and redirects to `/login`.

The Navbar shows the username and designation from that stored object.

For the admin endpoints the browser sends the signed-in user's MongoDB id in an
`x-user-id` header; the server loads that document from MongoDB and checks
`work.designation === 'Admin'`. Everything here is client-side state, so this is
a development template: anyone can edit `localStorage`.

## Setup

1. Install both projects:

   ```bash
   npm run install:all
   ```

2. Run MongoDB locally (or use a MongoDB Atlas connection string). The backend
   reads `MONGODB_URI` from `backend/.env` and defaults to
   `mongodb://127.0.0.1:27017/HKD_ERP_DB` when the variable is missing:

   ```bash
   MONGODB_URI=mongodb://127.0.0.1:27017/HKD_ERP_DB
   ```

   The database and the `users` collection are created automatically on the
   first registration — there is no migration step.

3. Run both servers (separate terminals):

   ```bash
   npm run dev:backend    # http://localhost:5000
   npm run dev:frontend   # http://localhost:3000
   ```

## API (Express)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Register (multipart form + optional picture), return the user |
| POST | `/api/auth/login` | Check user name + password, return the user |
| GET | `/api/users` | List users (admin, `x-user-id` header) |
| PATCH | `/api/users/:id` | Edit a user (admin) |
| DELETE | `/api/users/:id` | Delete a user (admin) |

`:id` is the MongoDB `_id` of the user (a 24-character hex string).

## Structure

```
backend/
  server.js                              Express app (CORS, static uploads, errors, Mongo connect)
  config/db.js                           Mongoose connection (MONGODB_URI)
  models/model.js                        All Mongoose schemas (single `users` collection)
  routes/route.js                        All API route definitions
  controllers/userControllers/userController.js    register / login
  controllers/userControllers/adminController.js   user management (admin)
  middleware/authMiddleware.js           x-user-id guard + admin check
  uploads/                               Saved profile pictures

frontend/
  app/(Auth-Pages)/login/page.js         Login
  app/(Auth-Pages)/register/page.js      Registration
  app/page.js                            Dashboard (protected)
  app/users/page.js                      Manage users (admin only)
  app/components/AppShell.js             localStorage login check + layout
  app/components/SideNavBar.js           Navbar with user details
```

## Database design

Everything lives in one `users` collection. The organisation details are an
embedded `work` object (`{ factory, floor, department, designation }`) instead of
extra collections, so more work fields can be added without a migration:

```js
{
  _id: ObjectId("…"),
  username: "rahim.ahmed",
  password: "plain text for now",
  profilePicture: "/uploads/<uuid>.jpg",
  work: { factory: "Main Factory", floor: "1st Floor", department: "Production", designation: "Admin" },
  createdAt: ISODate("…")
}
```

## Theme

Flat teal and zinc, Tailwind-only: `bg-zinc-100` page, white `rounded-md` panels
with `border-zinc-300`, teal-800 accent, red-700 danger, IBM Plex Sans, no
shadows or gradients.

## Development notes

- **Passwords are stored as plain text** in this local development version.
- The registration form accepts **Admin** as a designation, so a new admin can be
  created there. Admin rights still come from the database document
  (`work.designation`), not from localStorage.
- Dropdown options are defined at the top of the register page (and the users
  page for admins), so no extra options collection or file is needed.
