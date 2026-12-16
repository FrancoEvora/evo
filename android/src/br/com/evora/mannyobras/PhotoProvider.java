package br.com.evora.mannyobras;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.UUID;

/** Exposes one pre-created JPEG per explicit, temporary camera URI grant. */
public final class PhotoProvider extends ContentProvider {
    static final String AUTHORITY = "br.com.evora.mannyobras.capture";

    static Uri create(Context context) throws IOException {
        String name = "foto-" + UUID.randomUUID() + ".jpg";
        File photo = new File(context.getCacheDir(), name);
        if (!photo.createNewFile()) throw new IOException();
        return Uri.parse("content://" + AUTHORITY + "/" + name);
    }

    static File file(Context context, Uri uri) throws FileNotFoundException {
        String path = uri.getEncodedPath();
        if (!AUTHORITY.equals(uri.getEncodedAuthority()) || path == null
                || !path.matches("/foto-[a-f0-9-]{36}\\.jpg")) throw new FileNotFoundException();
        File file = new File(context.getCacheDir(), path.substring(1));
        if (!file.isFile()) throw new FileNotFoundException();
        return file;
    }

    static void remove(Context context, Uri uri) {
        try { file(context, uri).delete(); } catch (FileNotFoundException ignored) {}
    }

    @Override public boolean onCreate() { return true; }

    @Override public String getType(Uri uri) { return "image/jpeg"; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(getContext(), uri), ParcelFileDescriptor.parseMode(mode));
    }

    @Override public Cursor query(Uri uri, String[] columns, String selection,
            String[] selectionArgs, String order) {
        File photo;
        try { photo = file(getContext(), uri); } catch (FileNotFoundException missing) { return null; }
        if (columns == null) columns = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String col : columns) {
            if (OpenableColumns.DISPLAY_NAME.equals(col)) row.add(photo.getName());
            else if (OpenableColumns.SIZE.equals(col)) row.add(photo.length());
            else row.add(null);
        }
        return cursor;
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String where, String[] args) { return 0; }
    @Override public int delete(Uri uri, String selection, String[] args) { return 0; }
}
