use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use serde::Deserialize;
use sqlx::SqlitePool;
use uuid::Uuid;

use crate::{charts, db};

#[derive(Clone)]
struct AppState {
    pool: SqlitePool,
    scrape_interval: Duration,
}

pub fn router(pool: SqlitePool, scrape_interval: Duration) -> Router {
    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .route("/api/targets", get(targets))
        .route("/api/targets/{id}/series", get(series))
        .route("/api/targets/{id}/charts/cpu", get(cpu_chart))
        .route("/api/targets/{id}/charts/memory", get(memory_chart))
        .route("/api/series/{id}/samples", get(samples))
        .fallback(crate::web::handler)
        .with_state(AppState {
            pool,
            scrape_interval,
        })
}

async fn targets(State(state): State<AppState>) -> Result<Json<Vec<db::TargetRow>>, Error> {
    Ok(Json(db::list_targets(&state.pool).await?))
}

async fn series(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<db::SeriesRow>>, Error> {
    Ok(Json(db::list_series(&state.pool, id).await?))
}

#[derive(Deserialize)]
struct Range {
    from: Option<i64>,
    to: Option<i64>,
}

impl Range {
    fn resolve(&self) -> (i64, i64) {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs() as i64);
        let to = self.to.unwrap_or(now);
        (self.from.unwrap_or(to - 3600), to)
    }
}

async fn samples(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    Query(range): Query<Range>,
) -> Result<Json<Vec<(i64, f64)>>, Error> {
    let (from, to) = range.resolve();
    Ok(Json(db::list_samples(&state.pool, id, from, to).await?))
}

#[derive(Deserialize)]
struct ChartQuery {
    from: Option<i64>,
    to: Option<i64>,
    points: Option<i64>,
}

impl ChartQuery {
    fn window(&self, state: &AppState) -> Result<charts::Window, Error> {
        let (from, to) = Range {
            from: self.from,
            to: self.to,
        }
        .resolve();
        if from >= to {
            return Err(Error::BadRequest("`from` must be before `to`"));
        }
        let points = self.points.unwrap_or(300).clamp(10, 2000);
        Ok(charts::Window::new(
            from,
            to,
            points,
            state.scrape_interval.as_secs() as i64,
        ))
    }
}

async fn cpu_chart(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Query(query): Query<ChartQuery>,
) -> Result<Json<charts::Chart>, Error> {
    let window = query.window(&state)?;
    Ok(Json(charts::cpu(&state.pool, id, &window).await?))
}

async fn memory_chart(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Query(query): Query<ChartQuery>,
) -> Result<Json<charts::Chart>, Error> {
    let window = query.window(&state)?;
    Ok(Json(charts::memory(&state.pool, id, &window).await?))
}

enum Error {
    BadRequest(&'static str),
    Internal(anyhow::Error),
}

impl<E: Into<anyhow::Error>> From<E> for Error {
    fn from(err: E) -> Self {
        Self::Internal(err.into())
    }
}

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        match self {
            Self::BadRequest(message) => (StatusCode::BAD_REQUEST, message).into_response(),
            Self::Internal(err) => {
                tracing::error!(error = %err, "request failed");
                StatusCode::INTERNAL_SERVER_ERROR.into_response()
            }
        }
    }
}
