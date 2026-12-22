package io.github.zushw.charge.adapter.web;

import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.transaction.CannotCreateTransactionException;

/**
 * The answer while the database cannot be used: try again. Saying so is safe on every route, since a
 * repeated creation carries the same key and creates nothing new.
 */
final class DatabaseAway {

    static final String RETRY_AFTER_SECONDS = "1";
    static final String DETAIL = "the service cannot reach its database; try again";

    static boolean is(Throwable error) {
        return error instanceof DataAccessResourceFailureException
                || error instanceof TransientDataAccessException
                || error instanceof CannotCreateTransactionException;
    }

    static ProblemDetail problem() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, DETAIL);
    }
}
