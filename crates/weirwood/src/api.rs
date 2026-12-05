use std::time::{SystemTime, UNIX_EPOCH};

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

use crate::db;

pub fn router(pool: SqlitePool) -> Router {
    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .route("/api/targets", get(targets))
        .route("/api/targets/{id}/series", get(series))
        .route("/api/series/{id}/samples", get(samples))
        .fallback(crate::web::handler)
        .with_state(pool)
}

async fn targets(State(pool): State<SqlitePool>) -> Result<Json<Vec<db::TargetRow>>, Error> {
    Ok(Json(db::list_targets(&pool).await?))
}

async fn series(
    State(pool): State<SqlitePool>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<db::SeriesRow>>, Error> {
    Ok(Json(db::list_series(&pool, id).await?))
}

#[derive(Deserialize)]
struct Range {
    from: Option<i64>,
    to: Option<i64>,
}

async fn samples(
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
    Query(range): Query<Range>,
) -> Result<Json<Vec<(i64, f64)>>, Error> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(anyhow::Error::from)?
        .as_secs() as i64;
    let to = range.to.unwrap_or(now);
    let from = range.from.unwrap_or(to - 3600);
    Ok(Json(db::list_samples(&pool, id, from, to).await?))
}

struct Error(anyhow::Error);

impl<E: Into<anyhow::Error>> From<E> for Error {
    fn from(err: E) -> Self {
        Self(err.into())
    }
}

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        tracing::error!(error = %self.0, "request failed");
        StatusCode::INTERNAL_SERVER_ERROR.into_response()
    }
}
