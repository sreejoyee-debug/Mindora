# Mindora
Mindora is a Machine Learning (ML) project designed to predict mental health scores using a trained ML model. It integrates FastAPI, Uvicorn, Pydantic, Scikit-learn, Pandas, NumPy, and Joblib to deliver efficient, data-driven predictions through a backend API.

## Deploy with Cloudflare Pages

The static website is hosted on Cloudflare Pages. A Pages Function exposes `/api/predict` and forwards prediction requests to the existing FastAPI service on Render. The Python/scikit-learn model stays on Render; the function does not store or transform submitted answers.

1. Make sure the FastAPI service is deployed and responds at `https://mindora-n0nb.onrender.com/predict`.
2. In Cloudflare, create a Pages project connected to this repository. Use no framework, set the build command to `node scripts/build-pages.mjs`, and set the build output directory to `public`.
3. In the Pages project settings, add the `MINDORA_API_ORIGIN` environment variable for both Production and Preview. Set it to the API's origin only, for example `https://mindora-n0nb.onrender.com` (no `/predict` suffix).
4. Deploy the project. Pages builds only `index.html`, `style.css`, and `script.js` into `public`, so the model, notebook, and dataset are not published as website assets. The Pages Function is discovered from `functions/api/predict.js`.

The website calls its same-origin `/api/predict` route, so the browser does not need direct cross-origin access to Render. Render may take longer to answer after an idle period; adjust the frontend request timeout in `script.js` if your Render plan's cold start exceeds it.

## Run locally

Install the packages in `requirements.txt`, then start the API with `uvicorn main:app --reload --port 2200`. To preview the Cloudflare Pages flow locally, run `node scripts/build-pages.mjs`, then run `npx wrangler pages dev --binding MINDORA_API_ORIGIN=https://mindora-n0nb.onrender.com`.
