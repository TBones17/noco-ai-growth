import {
  createServerClient,
  type CookieOptions,
} from "@supabase/ssr";
import {
  NextResponse,
  type NextRequest,
} from "next/server";

export async function updateSession(
  request: NextRequest
) {
  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet) {
          cookiesToSet.forEach(
            ({ name, value }) =>
              request.cookies.set(
                name,
                value
              )
          );

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(
            ({
              name,
              value,
              options,
            }) =>
              response.cookies.set(
                name,
                value,
                options as CookieOptions
              )
          );
        },
      },
    }
  );

  const { data, error } =
    await supabase.auth.getClaims();

  const isLoggedIn =
    !error && Boolean(data?.claims);

  const pathname =
    request.nextUrl.pathname;

  const isLoginPage =
    pathname === "/login";

  if (!isLoggedIn && !isLoginPage) {
    const url =
      request.nextUrl.clone();

    url.pathname = "/login";

    return NextResponse.redirect(url);
  }

  if (isLoggedIn && isLoginPage) {
    const url =
      request.nextUrl.clone();

    url.pathname = "/prospects";

    return NextResponse.redirect(url);
  }

  return response;
}