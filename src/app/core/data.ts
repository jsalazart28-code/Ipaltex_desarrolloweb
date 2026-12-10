import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, Observable, tap } from 'rxjs';

export interface Product {
  id: number; name: string; code: string; category: string; material: string;
  price: number; description: string; colors: string[]; image: string;
}
export interface Stock {
  id: number; productId: number; location: string; color: string;
  lot: string; roll: string; quantity: number;
}

const API = 'https://4tvmgwb2fd.execute-api.us-east-1.amazonaws.com';
const imageFor = (category: string) => {
  const c = (category || '').toLowerCase();
  if (c.includes('lino')) return 'images/lino.svg';
  if (c.includes('algod')) return 'images/algodon.svg';
  if (c.includes('poli')) return 'images/saten.svg';
  return 'images/gabardina.svg';
};

@Injectable({ providedIn: 'root' })
export class Data {
  private http = inject(HttpClient);
  categories: string[] = [];
  locations: string[] = [];
  products: Product[] = [];
  stock: Stock[] = [];
  loading = true;
  error = '';

  constructor() { this.reload(); }

  reload(): void {
    this.loading = true;
    forkJoin({
      products: this.http.get<any[]>(`${API}/producto`),
      categories: this.http.get<any[]>(`${API}/categorias`),
      colors: this.http.get<any[]>(`${API}/colores`),
      variants: this.http.get<any[]>(`${API}/variantes`),
      locations: this.http.get<any[]>(`${API}/ubicaciones`),
      inventory: this.http.get<any[]>(`${API}/inventario`)
    }).subscribe({
      next: data => {
        this.categoryRows = data.categories;
        this.categories = data.categories.map(x => x.nombre);
        this.locations = data.locations.map(x => x.nombre);
        const variantsByProduct = new Map<number, any[]>();
        const productByVariant = new Map<number, number>();
        for (const v of data.variants) {
          const list = variantsByProduct.get(Number(v.id_producto)) || [];
          list.push(v); variantsByProduct.set(Number(v.id_producto), list);
          productByVariant.set(Number(v.id_variante), Number(v.id_producto));
        }
        this.products = data.products.map(p => {
          const id = Number(p.id_producto);
          const category = p.categoria || '';
          const colors = [...new Set((variantsByProduct.get(id) || []).map(v => v.color).filter(Boolean))] as string[];
          return {
            id, name: p.nombre, code: p.codigo, category,
            material: p.composicion || 'Material textil',
            price: Number(p.precio_por_metro || 0),
            description: p.descripcion || 'Consulta las características de esta tela.',
            colors, image: p.imagen_url || imageFor(category)
          };
        });
        this.stock = data.inventory.map((s, index) => ({
          id: Number(s.id_inventario || index + 1),
          productId: productByVariant.get(Number(s.id_variante)) || 0,
          location: s.ubicacion || 'Sin ubicación', color: s.color || '—',
          lot: '—', roll: s.codigo_variante || '—',
          quantity: Number(s.stock_metros || 0)
        })).filter(s => s.productId > 0);
        this.loading = false; this.error = '';
      },
      error: err => {
        console.error('Error cargando IPALTEX desde API:', err);
        this.loading = false;
        this.error = 'No se pudieron cargar los datos de AWS. Verifica API Gateway y CORS.';
      }
    });
  }

  total(id: number): number {
    return this.stock.filter(s => s.productId === id).reduce((a, s) => a + s.quantity, 0);
  }
  byLocation(location: string): number {
    return this.stock.filter(s => s.location === location).reduce((a, s) => a + s.quantity, 0);
  }
  categoryId(category: string): number {
    // Las categorías se consultan desde RDS; este método resuelve el ID por nombre.
    return this.categoryRows.find(c => c.nombre === category)?.id_categoria || 0;
  }
  private categoryRows: any[] = [];

  save(p: Product): Observable<any> {
    const payload = {
      codigo: p.code, nombre: p.name, descripcion: p.description,
      id_categoria: this.categoryId(p.category), composicion: p.material,
      precio_por_metro: p.price, imagen_url: p.image.startsWith('data:') ? null : p.image
    };
    const request = p.id
      ? this.http.put(`${API}/producto/${p.id}`, payload)
      : this.http.post(`${API}/producto`, payload);
    return request.pipe(tap(() => this.reload()));
  }
  remove(id: number): Observable<any> {
    return this.http.delete(`${API}/producto/${id}`).pipe(tap(() => this.reload()));
  }
}
