# Service Book

A small workshop-style web app for keeping vehicle service records: one page per vehicle with its service history, parts and jobs, costs, documents and follow-ups.

It is a plain static site (HTML, CSS and JavaScript, no build step), so it runs on GitHub Pages, Netlify or any web host.

## Folders

```
index.html          app shell
styles.css          look and layout
app.js              all the screens and charts (uses d3 from cdnjs)
data/garage.json    the list of vehicles
data/vehicles/      one JSON file per vehicle (visits, line items, follow-ups, documents)
bills/              bill images shown in the app (JPG)
originals/          the original PDF and photo files
```

## Put it online with GitHub Pages

1. Create a repository on GitHub, for example `vehicle-records`.
2. Upload everything in this folder to the repository (Add file → Upload files).
3. Go to Settings → Pages, choose "Deploy from a branch", pick `main` and `/ (root)`, then Save.
4. After a minute the site is at `https://<your-user>.github.io/vehicle-records/`.

Free GitHub Pages only works with a **public** repository, so anyone with the link can see the bills. For private records, keep the repo private and host it with Netlify or Cloudflare Pages behind a password, or leave `originals/` and `bills/` out.

## Add a bill

Open `data/vehicles/<plate>.json` and add a visit to `visits`:

```json
{
  "id": "2027-02-01", "date": "2027-02-01", "km": 258000,
  "garage": "Jayaratne Engineering Services", "type": "General service",
  "summary": "Lube service, oil and filters", "total": 30000, "discount": 0,
  "warranty": null, "next_due": {"date": "2027-08-01", "km": 263000},
  "bill_image": "bills/2027-02-01.jpg", "original": "originals/2027-02-01.pdf",
  "items": [
    {"kind": "Part", "category": "Oil & filters", "component": "Engine oil", "item": "Engine oil Toyota 0W-20, 4L", "qty": 1, "unit_price": 18675, "amount": 18675, "note": null}
  ]
}
```

- `type` is one of: General service, Service + repairs, Repair & maintenance, Tyres & wheels. A bill with 0W-20 oil and an oil filter is a general service.
- `category` is one of: Oil & filters, Service labour, Brakes, Hybrid battery, Transmission, Suspension & drivetrain, Cooling, Engine, Tyres & wheels, Other.
- `component` groups the same job across visits (Engine oil, Oil filter, Brake service, …) for the "Parts & jobs" view.
- `kind` is Part, Labour, Tax or Discount.

## Add a vehicle

1. Copy `data/vehicles/caq-0808.json` to a new file, e.g. `data/vehicles/cbb-1234.json`, and fill it in.
2. Add it to `data/garage.json`:

```json
{"id": "cbb-1234", "file": "data/vehicles/cbb-1234.json", "plate": {"province": "WP", "number": "CBB-1234"}, "name": "Honda Vezel", "year": 2017}
```

## Run it on your computer

The app loads its data with `fetch`, so open it through a local web server rather than double-clicking `index.html`:

```
python3 -m http.server 8000
```

Then visit http://localhost:8000.
