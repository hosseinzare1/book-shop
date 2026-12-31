import { Inject, Injectable } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { APP_CONFIG, AppConfig } from '../config/config';
import { MongoService } from '../mongo/mongo.service';
import { CategoryDoc } from '../mongo/schemas';
import { CategoryListDto } from './category.dto';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly mongo: MongoService,
    private readonly cache: CacheService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** All categories in display order, with the number of books that are not deleted. Cached. */
  async list(): Promise<CategoryListDto> {
    const key = this.cache.categoriesKey(await this.cache.generation());
    const hit = await this.cache.get<CategoryListDto>('categories', key);
    return hit ?? this.cache.load(key, this.config.cache.listTtlSeconds, () => this.read());
  }

  private async read(): Promise<CategoryListDto> {
    const [categories, counts] = await Promise.all([
      this.mongo.categories.find().sort({ sortOrder: 1, _id: 1 }).lean<CategoryDoc[]>(),
      this.mongo.books.aggregate<{ _id: string; n: number }>([
        { $match: { deletedAt: null } },
        { $unwind: '$categories' },
        { $group: { _id: '$categories', n: { $sum: 1 } } },
      ]),
    ]);
    const bySlug = new Map(counts.map((c) => [c._id, c.n]));
    return { items: categories.map((c) => ({ slug: c._id, name: c.name, bookCount: bySlug.get(c._id) ?? 0 })) };
  }
}
