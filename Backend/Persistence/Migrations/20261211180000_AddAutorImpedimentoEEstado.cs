using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Persistence.Context;

namespace Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261211180000_AddAutorImpedimentoEEstado")]
public class AddAutorImpedimentoEEstado : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "ImpedidoEEstadoPorUsuarioId",
            table: "ItensInventariados",
            type: "char(36)",
            nullable: true,
            collation: "ascii_general_ci");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "ImpedidoEEstadoPorUsuarioId", table: "ItensInventariados");
    }
}
