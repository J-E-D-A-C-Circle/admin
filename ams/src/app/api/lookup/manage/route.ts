import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { regions, stations, departments, assetCategories, assetSubcategories } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { verifyAuth, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';

function isDuplicateError(err: any): boolean {
  const code = err?.code || err?.cause?.code;
  const errno = err?.errno || err?.cause?.errno;
  return code === 'ER_DUP_ENTRY' || errno === 1062;
}

// POST: Add new CMS entry
export async function POST(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (caller.role !== 'Super Admin') {
      return forbiddenResponse('Only Super Admins can manage CMS entries');
    }

    const { type, payload } = await req.json();
    if (!type || !payload) {
      return NextResponse.json({ message: 'Type and payload are required' }, { status: 400 });
    }

    let result;
    if (type === 'regions') {
      if (!payload.name || !payload.code) {
        return NextResponse.json({ message: 'Name and Code are required' }, { status: 400 });
      }
      await db.insert(regions).values({ name: payload.name.trim(), code: payload.code.trim().toUpperCase() });
      result = { message: 'Region created successfully' };
    } else if (type === 'stations') {
      if (!payload.name || !payload.regionId) {
        return NextResponse.json({ message: 'Name and Region are required' }, { status: 400 });
      }
      await db.insert(stations).values({
        name: payload.name.trim(),
        regionId: parseInt(payload.regionId, 10),
        code: payload.code ? String(payload.code).trim().toUpperCase() : null,
        city: payload.city ? String(payload.city).trim() : null,
        latitude: payload.latitude ? String(payload.latitude) : null,
        longitude: payload.longitude ? String(payload.longitude) : null,
        address: payload.address ? String(payload.address).trim() : null,
        phone: payload.phone ? String(payload.phone).trim() : null,
      });
      result = { message: 'Station created successfully' };
    } else if (type === 'departments') {
      if (!payload.name) {
        return NextResponse.json({ message: 'Name is required' }, { status: 400 });
      }
      await db.insert(departments).values({ name: payload.name.trim() });
      result = { message: 'Department created successfully' };
    } else if (type === 'categories') {
      if (!payload.name || !payload.code) {
        return NextResponse.json({ message: 'Name and Code are required' }, { status: 400 });
      }
      await db.insert(assetCategories).values({
        name: payload.name.trim(),
        code: payload.code.trim().toUpperCase(),
      });
      result = { message: 'Category created successfully' };
    } else if (type === 'subcategories') {
      if (!payload.name || !payload.code || !payload.categoryId) {
        return NextResponse.json({ message: 'Name, Code, and Category are required' }, { status: 400 });
      }
      await db.insert(assetSubcategories).values({
        name: payload.name.trim(),
        code: payload.code.trim().toUpperCase(),
        categoryId: parseInt(payload.categoryId, 10),
      });
      result = { message: 'Subcategory created successfully' };
    } else {
      return NextResponse.json({ message: 'Invalid CMS entry type' }, { status: 400 });
    }

    await logAudit(`Created CMS entry in ${type}`, caller.sub, req, payload.name);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Create CMS entry error:', err);
    if (isDuplicateError(err)) {
      return NextResponse.json(
        { message: 'A CMS entry with this name or code already exists.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}

// PUT: Update existing CMS entry
export async function PUT(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (caller.role !== 'Super Admin') {
      return forbiddenResponse('Only Super Admins can manage CMS entries');
    }

    const { type, id, payload } = await req.json();
    if (!type || !id || !payload) {
      return NextResponse.json({ message: 'Type, ID, and payload are required' }, { status: 400 });
    }

    let result;
    if (type === 'regions') {
      if (!payload.name || !payload.code) {
        return NextResponse.json({ message: 'Name and Code are required' }, { status: 400 });
      }
      await db
        .update(regions)
        .set({ name: payload.name.trim(), code: payload.code.trim().toUpperCase() })
        .where(eq(regions.id, id));
      result = { message: 'Region updated successfully' };
    } else if (type === 'stations') {
      if (!payload.name || !payload.regionId) {
        return NextResponse.json({ message: 'Name and Region are required' }, { status: 400 });
      }
      await db
        .update(stations)
        .set({
          name: payload.name.trim(),
          regionId: parseInt(payload.regionId, 10),
          code: payload.code !== undefined ? (payload.code ? String(payload.code).trim().toUpperCase() : null) : undefined,
          city: payload.city !== undefined ? (payload.city ? String(payload.city).trim() : null) : undefined,
          latitude: payload.latitude !== undefined ? (payload.latitude ? String(payload.latitude) : null) : undefined,
          longitude: payload.longitude !== undefined ? (payload.longitude ? String(payload.longitude) : null) : undefined,
          address: payload.address !== undefined ? (payload.address ? String(payload.address).trim() : null) : undefined,
          phone: payload.phone !== undefined ? (payload.phone ? String(payload.phone).trim() : null) : undefined,
        })
        .where(eq(stations.id, id));
      result = { message: 'Station updated successfully' };
    } else if (type === 'departments') {
      if (!payload.name) {
        return NextResponse.json({ message: 'Name is required' }, { status: 400 });
      }
      await db.update(departments).set({ name: payload.name.trim() }).where(eq(departments.id, id));
      result = { message: 'Department updated successfully' };
    } else if (type === 'categories') {
      if (!payload.name || !payload.code) {
        return NextResponse.json({ message: 'Name and Code are required' }, { status: 400 });
      }
      await db
        .update(assetCategories)
        .set({ name: payload.name.trim(), code: payload.code.trim().toUpperCase() })
        .where(eq(assetCategories.id, id));
      result = { message: 'Category updated successfully' };
    } else if (type === 'subcategories') {
      if (!payload.name || !payload.code || !payload.categoryId) {
        return NextResponse.json({ message: 'Name, Code, and Category are required' }, { status: 400 });
      }
      await db
        .update(assetSubcategories)
        .set({
          name: payload.name.trim(),
          code: payload.code.trim().toUpperCase(),
          categoryId: parseInt(payload.categoryId, 10),
        })
        .where(eq(assetSubcategories.id, id));
      result = { message: 'Subcategory updated successfully' };
    } else {
      return NextResponse.json({ message: 'Invalid CMS entry type' }, { status: 400 });
    }

    await logAudit(`Updated CMS entry in ${type} (ID: ${id})`, caller.sub, req, payload.name);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Update CMS entry error:', err);
    if (isDuplicateError(err)) {
      return NextResponse.json(
        { message: 'A CMS entry with this name or code already exists.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}

// DELETE: Delete CMS entry
export async function DELETE(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (caller.role !== 'Super Admin') {
      return forbiddenResponse('Only Super Admins can manage CMS entries');
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const idStr = searchParams.get('id');

    if (!type || !idStr) {
      return NextResponse.json({ message: 'Type and ID are required' }, { status: 400 });
    }

    const id = parseInt(idStr, 10);

    if (type === 'regions') {
      await db.delete(regions).where(eq(regions.id, id));
    } else if (type === 'stations') {
      await db.delete(stations).where(eq(stations.id, id));
    } else if (type === 'departments') {
      await db.delete(departments).where(eq(departments.id, id));
    } else if (type === 'categories') {
      await db.delete(assetCategories).where(eq(assetCategories.id, id));
    } else if (type === 'subcategories') {
      await db.delete(assetSubcategories).where(eq(assetSubcategories.id, id));
    } else {
      return NextResponse.json({ message: 'Invalid CMS entry type' }, { status: 400 });
    }

    await logAudit(`Deleted CMS entry in ${type} (ID: ${id})`, caller.sub, req, String(id));
    return NextResponse.json({ success: true, message: 'CMS entry deleted successfully' });
  } catch (err: any) {
    console.error('Delete CMS entry error:', err);
    const code = err?.code || err?.cause?.code;
    const errno = err?.errno || err?.cause?.errno;
    if (code === 'ER_ROW_IS_REFERENCED_2' || errno === 1451) {
      return NextResponse.json(
        { message: 'Cannot delete this entry because existing assets, employees, or stations still reference it.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
