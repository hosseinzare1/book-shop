import { ProblemException, Problems } from '../common/problem/problem';

/** Product Service problem types (docs/api/README.md#problem-types). */
export const ProductProblems = {
  isbnTaken: (isbn: string) =>
    new ProblemException('isbn-taken', 'ISBN already exists', 409, `A book with ISBN ${isbn} already exists.`),
  unknownCategory: (field: string, slug: string) =>
    new ProblemException('unknown-category', 'Unknown category', 422, `Category '${slug}' does not exist.`, {
      errors: [{ field, code: 'invalid_value', message: `unknown category '${slug}'` }],
    }),
  insufficientStock: (remove: number, available: number) =>
    new ProblemException(
      'insufficient-stock',
      'Insufficient stock',
      409,
      `Cannot remove ${remove} copies; only ${available} are available.`,
    ),
  bookNotFound: () => Problems.notFound('The book does not exist or was deleted.'),
};
